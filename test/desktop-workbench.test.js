'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench, layoutDialog, exclusiveNativeCommands } = require('./support/desktop-workbench-harness.js');
const { glyphClass: javaGutterRunClass } = require('../desktop/java-gutter-breakpoints.cjs');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { parseDataSourceSnippet } = require('../src/db/datagrip-project-files');
const { createDataSourceTemplates } = require('../src/db/data-source-templates');

// Menus and Toolbars is one action tree, as in the original: open the groups on a path and select its last row.
const actionTree = dialog => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const rows = () => descendants(dialog()).filter(element => element.className === 'rb-actions-tree-row');
  const locate = labels => {
    const all = rows(); let from = 0, row;
    for (const [depth, label] of labels.entries()) {
      row = undefined;
      for (let index = from; index < all.length; index++) {
        const level = Number(all[index].attributes.get('aria-level'));
        if (level <= depth) break;
        if (level === depth + 1 && all[index].textContent === label) { row = all[index]; from = index + 1; break; }
      }
      if (!row) return undefined;
    }
    return row;
  };
  const open = (...labels) => {
    for (let count = 1; count < labels.length; count++) {
      const row = locate(labels.slice(0, count));
      if (row?.attributes.get('aria-expanded') === 'false') row.listeners.get('dblclick')();
    }
    return locate(labels);
  };
  const pick = (...labels) => { const row = open(...labels); assert.ok(row, labels.join(' > ')); row.click(); return row; };
  const selected = () => rows().find(row => row.attributes.get('aria-selected') === 'true')?.textContent;
  const level = depth => rows().filter(row => row.attributes.get('aria-level') === String(depth)).map(row => row.textContent);
  const choose = label => {
    const panel = descendants(dialog()).filter(element => element.className === 'rb-settings-toolbar-popup').at(-1);
    return panel && descendants(panel).find(element => element.tag === 'button' && element.textContent === label);
  };
  return { rows, locate, open, pick, selected, level, choose };
};

// Run and Debug are named after what they would start, so a toolbar is compared by their icons.
const toolName = element => [['play', 'Run Java'], ['debug-alt', 'Debug Java']].find(([icon]) =>
  element.children[0]?.className.split(' ').includes(`codicon-${icon}`))?.[1] ?? (element.attributes.get('aria-label') || element.textContent);
const runState = more => ({ configurations: [], selected: null, recent: [], pinned: [], expanded: false,
  file: { name: 'Main.java', runnable: true }, context: { name: 'Main' }, ...more });

test('Advanced Settings Find / Replace limit stages changes', async () => {
  const key = 'rocketbrain.workbench.findPreviewMaxResults';
  const label = 'Maximum number of results to show in Find in Files/Show Usages preview';
  const user = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({default: [key]}),
      inspect: selected => selected === key ? {defaultValue: 100, userValue: user.get(key)} : {},
      getValue: selected => selected === key ? user.get(key) ?? 100 : undefined,
      async updateValue(selected, value) {user.set(selected, value);},
    },
    workspaceFolders: [{uri: {scheme: 'file', path: '/project'}}],
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const settingsDialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const setting = () => descendants(settingsDialog()).find(element => element.attributes.get('aria-label') === label);
  const button = text => descendants(settingsDialog()).find(element => element.tag === 'button' && element.textContent === text);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', {page: 'advanced-settings'});
  const headings = descendants(settingsDialog()).filter(element => element.className === 'rb-settings-section-heading')
    .map(element => element.textContent);
  assert.equal(headings.length, 40, 'the IntelliJ IDEA sections of Advanced Settings');
  assert.ok(headings.includes('Find/Replace'));
  setting().value = '15'; setting().listeners.get('input')();
  button('Cancel').click();
  assert.equal(user.has(key), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', {page: 'advanced-settings'});
  assert.equal(setting().value, '100');
  setting().value = '20.5'; setting().listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(user.has(key), false);
  setting().value = '20'; setting().listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(user.get(key), 20);
  button('Cancel').click();
});

const dataSourcesBackdrop = workbench => workbench.auxiliaryWindows
  .map(window => window.container.querySelector('.rb-datasources-backdrop')).find(Boolean);

test('managed SQL toolbar recovers late context in one unstyled group', () => {
  const w = createWorkbench('datagrip', false, 1, [], {
    activeEditor: { resource: { toString: () => 'managed.sql' } }
  });
  const part = w.part('workbench.parts.editor'), doc = w.root.ownerDocument;
  const group = doc.createElement('div'), row = doc.createElement('div');
  group.className = 'editor-group-container'; row.className = 'breadcrumbs-below-tabs';
  group.append(row); part.append(group); part.querySelectorAll = () => [row];
  w.updateContext('rocketbrain.sqlToolbarResolveMode', 'Playground');
  assert.equal(row.children[0].getAttribute('aria-label'), 'SQL Console');
});

test('managed DataGrip table DDL uses a two-action row below tabs', async () => {
  const calls = [];
  const resource = { scheme: 'rocketbrain-object-source',
    path: '/Database/Owned Maria/fixture/tables/departments', query: 'rbDdlProfile=Owned Maria',
    toString: () => 'rocketbrain-object-source:/Database/Owned%20Maria/fixture/tables/departments?rbDdlProfile=Owned%20Maria' };
  const settings = { activeEditor: { resource }, externalCommands: {
    'rocketbrain.db.refreshObjectSource': uri => calls.push(['refresh', uri]),
    'rocketbrain.db.openDdlTableData': uri => calls.push(['table', uri]),
  }, profileStorage: new Map([['rocketbrain.workbench.mainToolbar.v1', JSON.stringify({ database: ['Run SQL'] })]]) };
  const workbench = createWorkbench('datagrip', false, 1, [], settings);
  const document = workbench.root.ownerDocument;
  const group = document.createElement('div'); group.className = 'editor-group-container active';
  const row = document.createElement('div'); row.className = 'breadcrumbs-below-tabs hidden';
  group.append(row);
  const nativeQuery = workbench.root.querySelector.bind(workbench.root);
  workbench.root.querySelector = selector => selector === '.part.editor .editor-group-container.active'
    ? group : nativeQuery(selector);
  workbench.updateContext('rocketbrain.profileDdlEditor', true);
  const toolbar = row.children[0];
  assert.equal(toolbar.getAttribute('aria-label'), 'Database Object Definition');
  assert.deepEqual(toolbar.children.map(child => child.getAttribute('aria-label')),
    ['Refresh', 'Edit Data']);
  assert.equal(row.classList.contains('rb-ddl-source-host'), true);
  assert.equal(workbench.button('Run SQL').hidden, true);
  toolbar.children[0].click(); toolbar.children[1].click(); await flush();
  assert.deepEqual(calls, [['refresh', resource], ['table', resource]]);
  settings.activeEditor = { resource: { ...resource, path: '/Database/Owned Maria/fixture/views/latest', toString: () => 'rocketbrain-object-source:/Database/Owned%20Maria/fixture/views/latest?rbDdlProfile=Owned%20Maria' } };
  workbench.updateContext('rocketbrain.profileDdlEditor', false); workbench.updateContext('rocketbrain.profileDdlEditor', true);
  assert.deepEqual(row.children[0].children.map(child => [child.getAttribute('aria-label'), child.disabled]),
    [['Submit', true], ['Refresh', false], ['Roll back', true], ['Compare', true], ['Edit Data', false]]);
  settings.activeEditor = { resource: { scheme: 'file', path: '/fixture/query.sql', toString: () => 'file:/fixture/query.sql' } };
  workbench.updateContext('rocketbrain.profileDdlEditor', false);
  assert.equal(row.classList.contains('rb-ddl-source-host'), false);
  assert.equal(row.children.length, 0);
  assert.equal(workbench.button('Run SQL').hidden, false);

  const manifest = require('../package.json');
  const titleActions = manifest.contributes.menus['editor/title'];
  assert.ok(titleActions.filter(item => item.when?.includes('resourceLangId == sql'))
    .every(item => item.when.includes('!rocketbrain.profileDdlEditor')));
  assert.ok(titleActions.find(item => item.command === 'rocketbrain.db.refreshObjectSource')
    .when.includes('!rocketbrain.profileDdlEditor'));
});

test('managed SQL consoles alone replace breadcrumbs with working local controls and the observed transaction menu', async () => {
  const calls = [];
  let delayedState, releaseState;
  let selectedSchema = 'rocketbrain_fixture';
  const observed = { id: 'profile-console-7', connectionEpoch: 4, connectionId: 29,
    autocommit: true, transactionIsolation: 'REPEATABLE READ', transactionIsolationSelection: 'database-default', inTransaction: false,
    outcomeUnknown: false, needsReconnect: false };
  const settings = { activeEditor: { resource: { toString: () => 'console-a' } }, externalCommands: {
    'rocketbrain.consoleToolbar.transactionState': () => delayedState || observed,
    'rocketbrain.consoleToolbar.setAutocommit': input => calls.push(input),
    'rocketbrain.consoleToolbar.setResolveMode': ({ mode }) => {
      workbench.updateContext('rocketbrain.sqlToolbarResolveMode', mode); return { mode };
    },
    'rocketbrain.consoleToolbar.schemaState': () => ({ id: 'profile-console-7', connectionId: 29,
      connectionEpoch: 4, profileId: 'owned', database: selectedSchema,
      introspected: 'rocketbrain_fixture', available: ['rocketbrain_fixture', 'information_schema'] }),
    'rocketbrain.consoleToolbar.setSchema': ({ schema }) => {
      selectedSchema = schema; workbench.updateContext('rocketbrain.sqlToolbarSchema', schema); return { database: schema };
    },
  }, profileStorage: new Map([['rocketbrain.workbench.mainToolbar.v1', JSON.stringify({ database: ['Run SQL'] })]]) };
  const workbench = createWorkbench('datagrip', false, 1, [], settings);
  const document = workbench.root.ownerDocument;
  const group = document.createElement('div'); group.className = 'editor-group-container active';
  const row = document.createElement('div'); row.className = 'breadcrumbs-below-tabs';
  const breadcrumbs = document.createElement('div'); breadcrumbs.className = 'monaco-breadcrumbs';
  row.append(breadcrumbs); group.append(row);
  let activeGroup = group;
  const nativeQuery = workbench.root.querySelector.bind(workbench.root);
  workbench.root.querySelector = selector => selector === '.part.editor .editor-group-container.active'
    ? activeGroup : nativeQuery(selector);
  workbench.updateContext('rocketbrain.sqlToolbarRunnable', true);
  assert.equal(row.children[0], breadcrumbs, 'ordinary SQL editors retain breadcrumbs');
  workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', true);
  workbench.updateContext('rocketbrain.sqlToolbarAutocommit', true);
  workbench.updateContext('rocketbrain.sqlToolbarResolveMode', 'Playground');
  workbench.updateContext('rocketbrain.sqlToolbarSchema', selectedSchema);
  workbench.updateContext('rocketbrain.sqlToolbarIntrospectedSchema', 'rocketbrain_fixture');
  const toolbar = row.children[0];
  const button = label => toolbar.children.find(child => child.getAttribute?.('aria-label') === label);
  assert.equal(toolbar.getAttribute('aria-label'), 'SQL Console');
  assert.deepEqual(toolbar.children.filter(child => child.tag === 'button').map(child =>
    child.getAttribute('aria-label')), ['Execute Ctrl+Enter', 'Explain',
    'Browse Query History Ctrl+Alt+E', 'View Parameters', 'Query Execution Settings',
    'In-Editor Results', 'Tx: Auto', 'Commit Ctrl+Alt+Shift+Enter', 'Roll back', 'Cancel Running Statements Ctrl+F2', 'Playground',
    'Write, Explain, or Improve SQL with AI (Double Ctrl)', 'rocketbrain_fixture']);
  assert.deepEqual([button('Commit Ctrl+Alt+Shift+Enter').hidden, button('Roll back').hidden], [true, true], 'Auto mode has no transaction to end');
  assert.equal(button('Write, Explain, or Improve SQL with AI (Double Ctrl)').disabled, true);
  button('Playground').click();
  const resolveMenu = workbench.root.querySelector('.rb-sql-console-resolve-menu');
  assert.deepEqual(resolveMenu.children.slice(1, 3).map(child => child.textContent), ['Script', 'Playground']);
  assert.equal(resolveMenu.children[2].getAttribute('aria-checked'), 'true');
  resolveMenu.children[1].click(); await flush();
  assert.ok(button('Script'));
  button('Script').click();
  workbench.root.querySelector('.rb-sql-console-resolve-menu').children[2].click(); await flush();
  assert.ok(button('Playground'));
  button('rocketbrain_fixture').click(); await flush();
  const schemaMenu = workbench.root.querySelector('.rb-sql-console-schema-menu');
  assert.deepEqual(schemaMenu.children.map(child => child.textContent),
    ['rocketbrain_fixture', 'Non-Introspected', 'information_schema']);
  schemaMenu.children[2].click(); await flush();
  assert.ok(button('information_schema'));
  assert.equal(group.children[1].children[0].textContent, 'Current schema is not introspected.');
  button('information_schema').click(); await flush();
  workbench.root.querySelector('.rb-sql-console-schema-menu').children[0].click(); await flush();
  assert.ok(button('rocketbrain_fixture'));
  assert.equal(group.children.length, 1);
  assert.ok(row.classList.contains('rb-sql-console-host'));
  assert.equal(workbench.button('Run SQL').hidden, true, 'the global Execute action is replaced locally');
  assert.equal(button('Execute Ctrl+Enter').disabled, false);
  button('Execute Ctrl+Enter').click();
  button('Browse Query History Ctrl+Alt+E').click();
  button('Explain').click();
  const explain = workbench.root.querySelector('.rb-sql-console-explain-menu');
  assert.deepEqual(explain.children.map(child => child.textContent), ['Explain Plan', 'Explain Analyse']);
  assert.equal(explain.children[1].disabled, false, 'measured plans use this managed console profile');
  explain.children[0].click();
  await flush();
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.runQuery'));
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.sql.queryHistory'));
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.sql.explainVisual' &&
    event[2]?.toString() === 'console-a'));
  button('Explain').click();
  workbench.root.querySelector('.rb-sql-console-explain-menu').children[1].click();
  await flush();
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.sql.measurePlan' &&
    event[2]?.toString() === 'console-a'));
  button('Tx: Auto').click(); await flush();
  const menu = workbench.root.querySelector('.rb-sql-console-menu');
  assert.match(workbench.root.querySelector('.rb-workbench-style').textContent,
    /\.rb-sql-console-menu \{[^}]*width: 180px; min-width: 180px; max-width: 180px/u);
  assert.deepEqual(menu.children.map(child => child.textContent).filter(Boolean), [
    'Transaction Mode', 'Auto', 'Manual', 'Transaction Isolation', 'Database Default',
    'Read Uncommitted', 'Read Committed', 'Repeatable Read', 'Serializable',
    'Changes submitted to the database are auto-committed'
  ]);
  const checked = (popup, label) => popup.children.find(child => child.textContent === label).getAttribute('aria-checked');
  assert.equal(checked(menu, 'Database Default'), 'true');
  assert.equal(checked(menu, 'Repeatable Read'), 'false');
  assert.equal(menu.children.find(child => child.textContent === 'Database Default').title,
    'Effective server isolation: REPEATABLE READ');
  observed.transactionIsolationSelection = 'explicit';
  button('Tx: Auto').click(); await flush();
  const explicitMenu = workbench.root.querySelector('.rb-sql-console-menu');
  assert.equal(checked(explicitMenu, 'Database Default'), 'false');
  assert.equal(checked(explicitMenu, 'Repeatable Read'), 'true');
  explicitMenu.children.find(child => child.textContent === 'Manual').click(); await flush();
  assert.deepEqual(calls.map(({ observed: state, enabled }) => ({ observed: state, enabled })),
    [{ observed, enabled: false }]);
  observed.autocommit = false;
  workbench.updateContext('rocketbrain.sqlToolbarAutocommit', false);
  assert.ok(button('Tx: Manual'));
  button('Tx: Manual').click(); await flush();
  assert.equal(workbench.root.querySelector('.rb-sql-console-menu').children.at(-1).textContent,
    'Changes remain pending until you commit or roll back');
  const [commit, rollback] = [button('Commit Ctrl+Alt+Shift+Enter'), button('Roll back')];
  assert.deepEqual([commit.hidden, commit.disabled, rollback.disabled, button('Tx: Manual').disabled], [false, true, true, false]);
  workbench.updateContext('rocketbrain.sqlToolbarPendingTransaction', true);
  assert.deepEqual([commit.disabled, rollback.disabled, button('Tx: Manual').disabled], [false, false, true], 'the mode waits for the end of the transaction');
  rollback.click(); await flush();
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.rollback'));
  workbench.updateContext('rocketbrain.sqlToolbarPendingTransaction', false);
  observed.isolationLevels = false;
  button('Tx: Manual').click(); await flush();
  assert.deepEqual(workbench.root.querySelector('.rb-sql-console-menu').children.map(child => child.textContent).filter(Boolean),
    ['Transaction Mode', 'Auto', 'Manual', 'Changes remain pending until you commit or roll back'], 'SQLite has no isolation levels to choose');
  delete observed.isolationLevels;
  observed.autocommit = true;
  workbench.updateContext('rocketbrain.sqlToolbarAutocommit', true);
  workbench.updateContext('rocketbrain.sqlToolbarCanCancel', true);
  button('Cancel Running Statements Ctrl+F2').click();
  button('In-Editor Results').click(); await flush();
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.cancelQuery'));
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.results.enableInEditorForFile'));
  delayedState = new Promise(resolve => { releaseState = resolve; });
  button('Tx: Auto').click();
  settings.activeEditor = { resource: { toString: () => 'console-b' } };
  releaseState(observed); await flush();
  assert.equal(workbench.root.querySelector('.rb-sql-console-menu'), undefined,
    'a transaction menu requested by another console must not appear on the current editor');
  workbench.updateContext('rocketbrain.sqlToolbarResolveMode', undefined);
  workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', false);
  assert.equal(row.children[0], breadcrumbs);
  assert.equal(row.classList.contains('rb-sql-console-host'), false);
  assert.equal(workbench.button('Run SQL').hidden, false);
  workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', true);
  assert.equal(row.children[0].getAttribute('aria-label'), 'SQL Console');
  activeGroup = undefined; // A result grid or another editor group takes focus.
  workbench.updateContext('rocketbrain.sqlToolbarRunnable', false);
  assert.equal(row.children[0], breadcrumbs);
  activeGroup = group;
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  assert.equal(row.children[0].getAttribute('aria-label'), 'SQL Console', 'a console has the same bar in Java mode');
});

test('managed SQL Parameters auxiliary window confirms values and uses Execute or Close for a later run', async () => {
  const calls = [], errors = [];
  let failOpen = false;
  let savedValue = '<null>';
  const resource = { toString: () => 'console-parameters' };
  const workbench = createWorkbench('datagrip', false, 1, [], { activeEditor: { resource },
    failAuxiliaryOpen: () => failOpen, onNotificationError: error => errors.push(error), externalCommands: {
    'rocketbrain.sql.inspectParameters': request => {
      calls.push(['inspect', request]);
      return { reviewId: 'review-1', rows: [{ key: 'rb_probe_param', name: 'rb_probe_param',
        context: 'label = _', displayValue: savedValue }] };
    },
    'rocketbrain.sql.setParameterValue': input => { calls.push(['set', input]); savedValue = input.value; return true; },
    'rocketbrain.sql.confirmParameters': input => { calls.push(['confirm', input]); return true; },
    'rocketbrain.sql.cancelParameters': input => calls.push(['cancel', input])
  } });
  const document = workbench.root.ownerDocument;
  const group = document.createElement('div'); group.className = 'editor-group-container active';
  const row = document.createElement('div'); row.className = 'breadcrumbs-below-tabs';
  group.append(row);
  const nativeQuery = workbench.root.querySelector.bind(workbench.root);
  workbench.root.querySelector = selector => selector === '.part.editor .editor-group-container.active'
    ? group : nativeQuery(selector);
  workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', true);
  workbench.updateContext('rocketbrain.sqlToolbarRunnable', true);
  const toolbar = row.children[0];
  const latest = () => workbench.auxiliaryWindows.at(-1);
  const backdrop = () => latest()?.container.querySelector('.rb-sql-parameters-backdrop');
  toolbar.children.find(child => child.getAttribute?.('aria-label') === 'View Parameters').click();
  await flush();
  const dialog = backdrop()?.children[0];
  assert.equal(dialog?.getAttribute('aria-label'), 'Parameters');
  assert.deepEqual(JSON.parse(JSON.stringify(latest().options.bounds)), { width: 440, height: 134 });
  assert.equal(latest().options.frameless, true);
  assert.equal(latest().options.notResizable, true);
  assert.equal(workbench.root.inert, true);
  assert.equal(workbench.root.querySelector('.rb-sql-parameters-backdrop'), undefined);
  assert.ok(workbench.root.querySelector('.rb-sql-parameters-main-blocker'));
  assert.match(latest().container.querySelector('.rb-workbench-style').textContent,
    /\.rb-sql-parameters-window \.rb-sql-parameters-dialog \{[^}]*height: 100%/u);
  const fields = dialog.children[1].children[0].children;
  assert.deepEqual(fields.map(child => child.textContent), ['rb_probe_param', 'label = _', '<null>']);
  fields[2].click();
  const input = fields[2].children[0]; input.value = 'safe probe';
  dialog.children[2].children[1].click();
  await flush();
  assert.equal(backdrop(), undefined);
  assert.equal(Boolean(workbench.root.inert), false);
  assert.equal(workbench.root.querySelector('.rb-sql-parameters-main-blocker'), undefined);
  assert.deepEqual(calls.map(item => item[0]), ['inspect', 'set', 'confirm']);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1][1])),
    { reviewId: 'review-1', key: 'rb_probe_param', value: 'safe probe' });
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.runQuery'), false);
  toolbar.children.find(child => child.getAttribute?.('aria-label') === 'View Parameters').click();
  await flush();
  backdrop().children[0].children[0].children[1].click();
  await flush();
  assert.equal(backdrop(), undefined);
  assert.equal(calls.at(-1)[0], 'cancel');

  const executeRequest = { resource, sql: 'SELECT :rb_probe_param;', purpose: 'execute' };
  savedValue = '<null>';
  const emptyExecute = workbench.commands.executeCommand('rocketbrain.desktop.parametersDialog', executeRequest);
  await flush();
  const [status, execute, close] = backdrop().children[0].children[2].children;
  const value = backdrop().children[0].children[1].children[0].children[2].children[0];
  assert.equal(value.tag, 'input', 'the first value without a text waits for one');
  assert.deepEqual([status.tag, execute.textContent, execute.disabled], ['span', 'Execute', true]);
  value.value = '7'; value.listeners.get('input')({});
  assert.equal(execute.disabled, false);
  close.click();
  assert.equal(await emptyExecute, false);
  savedValue = 'safe probe';

  const firstExecute = workbench.commands.executeCommand('rocketbrain.desktop.parametersDialog', executeRequest);
  await flush();
  const executionDialog = backdrop()?.children[0];
  assert.equal(executionDialog?.children[1].children[0].children[2].textContent, 'safe probe');
  assert.deepEqual(executionDialog.children[2].children.slice(1).map(child => child.textContent),
    ['Execute', 'Close']);
  executionDialog.children[2].children[2].click();
  assert.equal(await firstExecute, false, 'Close must not authorize query execution');
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.runQuery'), false);

  const secondExecute = workbench.commands.executeCommand('rocketbrain.desktop.parametersDialog', executeRequest);
  await flush();
  backdrop().children[0].children[2].children[1].click();
  assert.equal(await secondExecute, true, 'Execute confirms the reviewed value');
  assert.equal(calls.filter(item => item[0] === 'confirm').length, 2);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.runQuery'), false,
    'the dialog returns consent to the query runner instead of launching a second query');

  toolbar.children.find(child => child.getAttribute?.('aria-label') === 'View Parameters').click();
  await flush();
  latest().window.sendKey({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(backdrop(), undefined);
  assert.equal(calls.at(-1)[0], 'cancel');
  assert.equal(Boolean(workbench.root.inert), false);

  toolbar.children.find(child => child.getAttribute?.('aria-label') === 'View Parameters').click();
  await flush();
  latest().closeByUser();
  await flush();
  assert.equal(backdrop(), undefined);
  assert.equal(calls.at(-1)[0], 'cancel');
  assert.equal(Boolean(workbench.root.inert), false);

  const opened = workbench.auxiliaryWindows.length;
  failOpen = true;
  toolbar.children.find(child => child.getAttribute?.('aria-label') === 'View Parameters').click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, opened);
  assert.equal(workbench.root.querySelector('.rb-sql-parameters-main-blocker'), undefined);
  assert.equal(calls.at(-1)[0], 'cancel');
  assert.match(String(errors[0]), /Auxiliary window unavailable/u);
});

test('Create Database and View dialogs expose Name, Source Text, editable Preview, and cancel or OK', async () => {
  const workbench = createWorkbench('datagrip');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-create-db-backdrop')?.children[0];
  const find = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.createDatabaseObjectDialog',
    { kind: 'database', schema: 'app', provider: 'mysql/mariadb' });
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Create Database');
  assert.equal(button('OK').disabled, true);
  find('Name').value = 'reporting'; find('Name').listeners.get('input')();
  assert.equal(find('Preview SQL').value, 'CREATE DATABASE `reporting`;');
  find('Preview SQL').value = 'CREATE DATABASE `reporting` ;';
  button('OK').click();
  const created = await pending;
  assert.equal(created.action, 'ok');
  assert.equal(created.name, 'reporting');
  assert.equal(created.sourceText, '');
  assert.equal(created.sql, 'CREATE DATABASE `reporting` ;');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.createDatabaseObjectDialog',
    { kind: 'view', schema: 'app', provider: 'mysql/mariadb' });
  await flush();
  find('Name').value = 'report_view'; find('Name').listeners.get('input')();
  find('Source Text').value = 'SELECT id FROM orders'; find('Source Text').listeners.get('input')();
  assert.equal(find('Preview SQL').value, 'CREATE VIEW `app`.`report_view` AS\nSELECT id FROM orders');
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pending).action, 'cancel');
});

test('Execute Routine dialog binds typed inputs, SQL NULL, read-only SQL preview, and cancellation', async () => {
  const workbench = createWorkbench('datagrip');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-execute-routine-backdrop')?.children[0];
  const find = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const request = { object: { schema: 'app', name: 'total', kind: 'function' },
    parameters: [{ name: 'amount', mode: 'IN', type: 'BIGINT', kind: 'integer' },
      { name: 'adjustment', mode: 'IN', type: 'DECIMAL(10,2)', kind: 'decimal' }],
    returns: { type: 'BIGINT', kind: 'integer' }, account: 'user@localhost',
    sql: 'SELECT `app`.`total`(?, ?) AS return_value' };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.executeRoutineDialog', request);
  await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(find('SQL Preview').readOnly, true);
  assert.equal(find('SQL Preview').value, request.sql);
  button('Cancel').click();
  assert.equal((await pending).action, 'cancel');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.executeRoutineDialog', request);
  await flush();
  find('Value for amount').value = '9007199254740993';
  find('SQL NULL for adjustment').checked = true;
  find('SQL NULL for adjustment').listeners.get('change')();
  assert.equal(find('Value for adjustment').disabled, true);
  button('OK').click();
  const response = await pending;
  assert.equal(response.action, 'ok');
  assert.equal(response.inputs[0].kind, 'integer');
  assert.equal(response.inputs[0].value, '9007199254740993');
  assert.equal(response.inputs[1].kind, 'null');
  assert.equal(response.sql, request.sql);
  pending = workbench.commands.executeCommand('rocketbrain.desktop.executeRoutineDialog', request);
  await flush();
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pending).action, 'cancel');
});

test('DataGrip table opens on a double click in Database Explorer only', async () => {
  const opened = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.openSelectedTable': () => opened.push('table') },
  });
  const doubleClick = workbench.root.listeners.get('dblclick');
  const table = { getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: selector => selector.includes('.codicon-table') ? {} : null };
  const schema = { getAttribute: key => key === 'aria-selected' ? 'true' : null, querySelector: () => null };
  const tableRow = { closest: selector => selector === '.monaco-list-row' ? table : null };
  const schemaRow = { closest: selector => selector === '.monaco-list-row' ? schema : null };
  const disclosure = { closest: selector => selector === '.monaco-list-row' ? table :
    selector.includes('.monaco-tl-twistie') ? {} : null };
  const action = { closest: selector => selector === '.monaco-list-row' ? table :
    selector.includes('.actions') ? {} : null };
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  doubleClick({ button: 0, target: tableRow });
  assert.deepEqual(opened, [], 'a non-table row must not open stale table data');
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', true);
  doubleClick({ button: 0, target: schemaRow });
  doubleClick({ button: 0, target: disclosure });
  doubleClick({ button: 0, target: action });
  doubleClick({ button: 2, target: tableRow });
  assert.deepEqual(opened, [], 'non-table rows, disclosures, actions, and other mouse buttons must not open data');
  doubleClick({ button: 0, target: tableRow });
  await flush();
  assert.deepEqual(opened, ['table']);
  const view = { getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: selector => selector.includes('.codicon-eye') ? {} : null };
  doubleClick({ button: 0, target: { closest: selector => selector === '.monaco-list-row' ? view : null } });
  await flush();
  assert.deepEqual(opened, ['table', 'table'], 'a selected PostgreSQL view uses the same data opening command');
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  doubleClick({ button: 0, target: tableRow });
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  doubleClick({ button: 0, target: tableRow });
  await flush();
  assert.deepEqual(opened, ['table', 'table'], 'other views and Java mode must not route into the database');
});

test('a registered Java main gutter glyph opens Run and Debug at that line without routing breakpoint clicks', async () => {
  const uri = 'file:///C:/project/src/main/java/Example.java';
  const launches = [];
  let onMouseDown, decorations = [];
  const editor = {
    getModel: () => ({ uri: { scheme: 'file', toString: () => uri }, getLanguageId: () => 'java' }),
    onMouseDown(listener) { onMouseDown = listener; return { dispose() { onMouseDown = undefined; } }; },
    onDidChangeModel() { return {dispose() {}}; },
    createDecorationsCollection() { return {set(items) {decorations=items;},clear() {decorations=[];}}; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    activeTextEditorControl: editor,
    externalCommands: { 'rocketbrain.java.gutterLaunch': payload => launches.push(payload) },
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    { uri, targets: [{ line: 4, label: 'Example.main()' }], revision: 20 });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    { uri, targets: [], revision: 19 }), false);
  assert.equal(decorations.length,1);
  assert.equal(decorations[0].options.glyphMargin.position,1);
  assert.equal(decorations[0].options.glyphMarginClassName,javaGutterRunClass);
  assert.equal(decorations[0].range.startLineNumber,5);
  let prevented = 0;
  const click = (lineNumber, extra = {}) => onMouseDown({
    target: { type: 2, position: { lineNumber }, detail: { isAfterLines: false },
      element: { className: extra.className || `cgmr ${javaGutterRunClass}`,
        classList: {contains: name =>
          (extra.className || `cgmr ${javaGutterRunClass}`).split(' ').includes(name)} } },
    event: { leftButton: true, rightButton: false, posx: 30, posy: 120,
      preventDefault() { prevented++; }, ...extra },
  });
  // A class of tests whose last run failed, and a test that passed.
  await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets', { uri, targets: [{ line: 2, label: 'CalcTest', suite: true, state: 'failed' }, { line: 4, label: 'adds()', state: 'passed' }], revision: 21 });
  assert.deepEqual([...decorations.map(item => item.options.glyphMarginClassName)], [`${javaGutterRunClass} rb-java-suite rb-java-failed`, `${javaGutterRunClass} rb-java-passed`]);
  await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets', { uri, targets: [{ line: 4, label: 'Example.main()' }], revision: 22 });
  click(6);
  click(5, { className: 'breakpoint' });
  click(5, { className: 'cgmr codicon-debug-breakpoint' });
  click(5, { className: 'cgmr' });
  assert.equal(workbench.root.querySelector('.rb-tool-window-context-menu'), undefined);
  click(5);
  const menu = workbench.root.querySelector('.rb-tool-window-context-menu');
  assert.ok(menu);
  assert.deepEqual(menu.children.map(item => item.textContent),
    ["Run 'Example.main()'", "Debug 'Example.main()'", "Run 'Example.main()' with Coverage", 'Modify Run Configuration…']);
  assert.equal(prevented, 1);
  menu.children[1].click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(launches)), [{ uri, line: 4, debug: true }]);
  assert.equal(workbench.root.querySelector('.rb-tool-window-context-menu'), undefined);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  click(5);
  assert.equal(workbench.root.querySelector('.rb-tool-window-context-menu'), undefined);
  const restartedRevision=Date.now()*1024+1;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    {uri,targets:[{line:4,label:'Example.main()'}],revision:restartedRevision}),true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    {uri,targets:[],revision:20}),false);
});

test('compiled desktop file commands resolve native explorer and clipboard services', async () => {
  const editor = { scheme: 'file', fsPath: 'C:\\project\\active file.sql' };
  const selected = { scheme: 'file', fsPath: 'C:\\project\\selected file.dat' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeEditor: { resource: editor },
    selectedFiles: [{ resource: selected, isDirectory: false }]
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.copyActiveFilePath');
  await workbench.commands.executeCommand('rocketbrain.desktop.copySelectedFilePath');
  await workbench.commands.executeCommand('rocketbrain.desktop.copySelectedFileReference');
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.events.at(-1))), ['command', 'rocketbrain.sql.copyFileReferences',
    [{ resource: selected, isDirectory: false }]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.moveSelectedFile');
  assert.deepEqual(workbench.events.filter(event => event[0] === 'clipboard'), [
    ['clipboard', editor.fsPath], ['clipboard', selected.fsPath]
  ]);
  assert.deepEqual(workbench.events.filter(event => event[1] === 'rocketbrain.editor.rememberClipboardText'), [
    ['command', 'rocketbrain.editor.rememberClipboardText', editor.fsPath],
    ['command', 'rocketbrain.editor.rememberClipboardText', selected.fsPath]
  ]);
  assert.deepEqual(workbench.events.at(-1), ['command', 'rocketbrain.sql.moveFile', selected]);
});

test('copy and cut capture the editor text prepared for the Windows clipboard without reading the system clipboard', async () => {
  const selections = [{ startLineNumber: 2 }];
  let readOnly = false;
  const focused = {
    getSelections: () => selections,
    getOption: option => { assert.equal(option, 105); return readOnly; },
    _getViewModel: () => ({
      model: { getEOL: () => '\r\n' },
      getEditorOption: option => { assert.equal(option, 45); return true; },
      getPlainTextToCopy(ranges, fullLine, forceCRLF) {
        assert.equal(ranges, selections);
        assert.equal(fullLine, true);
        assert.equal(forceCRLF, true);
        return { sourceText: ['first span', 'second span'] };
      }
    })
  };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: focused });
  await flush();
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', false), 'first span\r\nsecond span');
  assert.equal(workbench.events.at(-1)[1], 'editor.action.clipboardCopyAction');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', true), 'first span\r\nsecond span');
  assert.equal(workbench.events.at(-1)[1], 'editor.action.clipboardCutAction');
  readOnly = true;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', true), undefined);
});

test('the editor and tool switcher opens the prior editor and cycles while Control remains down', async () => {
  const editor = name => ({ getName: () => name, getDescription: () => 'src', isDisposed: () => false });
  const first = editor('First.java'), second = editor('Second.java');
  const group = { contains: candidate => [first, second].includes(candidate) };
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [{ editor: first, groupId: 7 }, { editor: second, groupId: 7 }],
    getGroup: id => id === 7 ? group : undefined
  });
  await flush();
  const switcher = () => workbench.root.children.find(child => child.className === 'rb-switcher');
  const labels = list => list.children.map(row => row.attributes.get('aria-label'));
  const selected = () => switcher().children[1].children.flatMap(list => list.children)
    .find(row => row.classList.contains('rb-selected'))?.attributes.get('aria-label');
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  assert.equal(switcher().attributes.get('aria-label'), 'Switcher');
  assert.equal(switcher().children[0].textContent, 'Switcher');
  const [tools, files] = switcher().children[1].children;
  assert.deepEqual(labels(files), ['First.java', 'Second.java']);
  // Ctrl+Tab opens the Switcher with Ctrl held: no tool window shortcuts and no Recent Locations row. TODO is last, as IntelliJ IDEA
  // lists it.
  assert.deepEqual(labels(tools), ['Terminal', 'Project', 'Problems', 'Structure', 'Services', 'Version Control', 'Bookmarks',
    'Coverage', 'Notifications', 'TODO']);
  assert.deepEqual(tools.children[1].children.map(part => part.textContent ?? ''), ['1', '', 'Project']);
  assert.equal(selected(), 'Second.java');
  workbench.windowListeners.get('keyup')({ key: 'Control', ctrlKey: false });
  await flush();
  assert.equal(workbench.events.find(item => item[0] === 'open-editor')[1], second);
  assert.equal(workbench.windowListeners.has('keyup'), false);
  assert.equal(switcher(), undefined);

  // Ctrl+Tab steps through the files; the Switcher keeps the key from the keybinding service.
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  let consumed = false;
  workbench.windowListeners.get('keydown')({
    key: 'Tab', ctrlKey: true, preventDefault() { consumed = true; }, stopImmediatePropagation() {}
  });
  assert.equal(consumed, true);
  assert.equal(selected(), 'First.java');
  workbench.windowListeners.get('keydown')({ key: 'ArrowLeft', preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(selected(), 'Terminal');
  // A tool window's mnemonic key opens it.
  const beforeProject = workbench.events.length;
  workbench.windowListeners.get('keydown')({ key: '1', preventDefault() {}, stopImmediatePropagation() {} });
  await flush();
  assert.equal(switcher(), undefined);
  assert.ok(workbench.events.slice(beforeProject).some(event =>
    event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain'));
});

test('tool shortcuts focus the last tool and stretch its usable docking edge', async () => {
  const workbench = createWorkbench();
  await flush();
  const sidebar = 'workbench.parts.sidebar', panel = 'workbench.parts.panel';
  workbench.focus(sidebar, 'rocketbrain.project');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'right');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'up');
  assert.deepEqual(workbench.events.filter(item => item[0] === 'resize'), [['resize', sidebar, 40, 0]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  workbench.focus('workbench.parts.editor');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusLastTool');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  workbench.button('Terminal').listeners.get('click')();
  await flush();
  workbench.focus(panel, 'terminal');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'up');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'down');
  assert.deepEqual(workbench.events.filter(item => item[0] === 'resize').slice(-2),
    [['resize', panel, 0, 40], ['resize', panel, 0, -40]]);
});

test('Services tool window targets the Java and Database panels in their respective modes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const servicesAction = () => workbench.menus.find(row => row.id?.id === 'RocketbrainToolWindowsMenu' &&
    row.item.command?.title === 'Services')?.item.command.id;
  const findUsages = () => workbench.menus.find(row => row.id?.id === 'RocketbrainFindMenu' &&
    row.item.command?.id === 'rocketbrain.java.findUsages');
  assert.ok(findUsages());
  const javaCommand = servicesAction();
  assert.ok(javaCommand);
  await workbench.commands.executeCommand(javaCommand);
  assert.deepEqual(workbench.events.at(-1), ['open-view', 'rocketbrain.java.servicesTool']);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush();
  assert.equal(findUsages(), undefined);
  const databaseCommand = servicesAction();
  assert.ok(databaseCommand);
  assert.notEqual(databaseCommand, javaCommand);
  await workbench.commands.executeCommand(databaseCommand);
  assert.deepEqual(workbench.events.at(-1), ['open-view', 'rocketbrain.dbServices']);
  workbench.button('Services').click();
  await flush();
  assert.deepEqual(workbench.events.at(-1), ['hidden', true, 'workbench.parts.panel']);
  workbench.button('Services').click();
  await flush();
  assert.deepEqual(workbench.events.at(-1), ['open-view', 'rocketbrain.dbServices']);
});

test('IDEA header gear opens a two-row popup and restores focus on Escape', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const gear = workbench.button('Settings');
  const menu = () => workbench.root.querySelector('.rb-main-gear-menu');
  gear.click(); await flush();
  assert.ok(menu());
  assert.equal(gear.attributes.get('aria-expanded'), 'true');
  assert.equal(workbench.activeElement, menu().children[0]);
  assert.deepEqual(menu().children.map(row => row.textContent), ['Settings…', 'View Mode…']);
  assert.equal(menu().children[1].attributes.get('aria-disabled'), 'true');
  let prevented = false;
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  assert.equal(menu(), undefined);
  assert.equal(workbench.activeElement, gear);
  assert.equal(gear.attributes.get('aria-expanded'), 'false');
  gear.click(); await flush();
  workbench.documentListeners.get('pointerdown')({ target: workbench.root });
  assert.equal(menu(), undefined, 'an outside click dismisses the popup');
  gear.click(); await flush();
  gear.click(); await flush();
  assert.equal(menu(), undefined, 'clicking the gear again toggles it closed');
  gear.click(); await flush();
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip'); await flush();
  assert.equal(menu(), undefined, 'switching products dismisses the IntelliJ menu');
  gear.click(); await flush();
  assert.ok(workbench.root.querySelector('.rb-settings-backdrop'), 'DataGrip keeps its observed Settings route');
});

test('File, header, native Settings command and Windows shortcut share a staged settings dialog', async () => {
  const writes = [];
  const user = new Map(), workspace = new Map();
  const defaults = new Map([['window.zoomLevel', 0], ['editor.fontSize', 14], ['files.insertFinalNewline', false]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key), workspaceValue: workspace.get(key) }),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      (target === 5 ? workspace : user).set(key, value);
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const action = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  // Editor > Font names its fields with labels, as the original form does.
  const size = () => { const label = find(element => element.tag === 'label' && element.textContent === 'Size:'); return find(element => element.id && element.id === label?.htmlFor); };
  assert.ok(workbench.menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.desktop.settingsDialog'));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-font' });
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(size().value, '14.0');
  size().value = '18'; size().listeners.get('input')();
  assert.equal(action('Apply').disabled, false);
  action('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.deepEqual(writes, []);

  workbench.button('Settings').click();
  await flush();
  const gearMenu = workbench.root.querySelector('.rb-main-gear-menu');
  assert.ok(gearMenu);
  assert.deepEqual(gearMenu.children.map(row => row.textContent), ['Settings…', 'View Mode…']);
  assert.equal(gearMenu.children[1].disabled, true, 'unobserved View Mode destination stays unassigned');
  gearMenu.children[0].click();
  await flush();
  assert.ok(dialog());
  action('Font').click();
  size().value = '16'; size().listeners.get('input')();
  action('Apply').click(); await flush();
  assert.deepEqual(writes, [['editor.fontSize', 16, 2]]);
  assert.ok(dialog(), 'Apply keeps the dialog open');
  assert.equal(field('Settings scope'), undefined, 'the original Settings dialog has no Settings for row');
  action('General').click();
  const finalNewline = field('Ensure every saved file ends with a line break');
  finalNewline.checked = true; finalNewline.listeners.get('change')();
  action('OK').click(); await flush();
  assert.deepEqual(writes.at(-1), ['files.insertFinalNewline', true, 2]);
  assert.equal(dialog(), undefined, 'OK closes after a successful write');
  await workbench.commands.executeCommand('workbench.action.openSettings');
  assert.ok(dialog(), 'native Settings command opens the same dialog');
  const search = field('Search settings'); search.value = 'ligatures'; search.listeners.get('input')();
  assert.ok(action('Font'));
  assert.equal(action('Appearance'), undefined);
  action('Cancel').click();
  await workbench.commands.executeCommand('workbench.action.openSettings', '@id:editor.fontSize');
  assert.equal(workbench.activeElement, size());
  action('Cancel').click();
});

test('Maven Importing stages JDK and VM options, rejects invalid values, and applies them together', async () => {
  const keys = ['rocketbrain.java.maven.importerJdkSource',
    'rocketbrain.java.maven.importerJavaHome', 'rocketbrain.java.maven.importerVmOptions'];
  const values = new Map([[keys[0], 'engine'], [keys[1], ''], [keys[2], '']]);
  const validated = [], applied = [];
  let valid = false;
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: keys }),
      inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
      getValue: key => values.get(key),
      async updateValue() { throw Error('Importer settings must use the batch command.'); },
    },
    externalCommands: {
      'rocketbrain.java.validateMavenImporterRuntime': value => {
        validated.push(value); return valid ? { ok: true } : { ok: false, error: 'Unsupported JDK' };
      },
      'rocketbrain.java.applyMavenImporterRuntime': changes => {
        applied.push(changes);
        for (const row of changes) values.set(row.key, row.value);
        return { applied: changes.length };
      },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'build-tools-maven-importing' });
  assert.ok(dialog());
  field('JDK for importer').value = 'custom'; field('JDK for importer').listeners.get('change')();
  field('Custom JDK path').value = 'C:\\JDK25'; field('Custom JDK path').listeners.get('input')();
  field('VM options for importer').value = '-Xmx768m'; field('VM options for importer').listeners.get('input')();
  button('Cancel').click();
  assert.equal(applied.length, 0);
  assert.equal(values.get(keys[0]), 'engine');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'build-tools-maven-importing' });
  field('JDK for importer').value = 'custom'; field('JDK for importer').listeners.get('change')();
  field('Custom JDK path').value = 'C:\\JDK25'; field('Custom JDK path').listeners.get('input')();
  field('VM options for importer').value = '-Xmx768m'; field('VM options for importer').listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 0);
  assert.equal(validated.at(-1)[keys[0]], 'custom');
  valid = true;
  button('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.deepEqual(Array.from(applied[0], row => row.key), keys);
  assert.equal(values.get(keys[0]), 'custom');
  assert.equal(values.get(keys[1]), 'C:\\JDK25');
  assert.equal(values.get(keys[2]), '-Xmx768m');
  button('Cancel').click();
});

test('Desktop Updates settings appear in the System Settings tree, stage changes, and route manual checks', async () => {
  const writes = [], checks = [];
  const defaults = new Map([
    ['rocketbrain.desktop.autoCheckUpdates', true],
    ['rocketbrain.desktop.updateChannel', 'installed'],
  ]);
  const current = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [...defaults.keys()] }),
      inspect: key => ({ defaultValue: defaults.get(key), userValue: current.get(key) }),
      async updateValue(key, value, target) { writes.push([key, value, target]); current.set(key, value); },
    },
    externalCommands: { 'rocketbrain.desktop.checkForUpdates': () => checks.push('check') },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const action = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'updates' });
  assert.equal(action('Updates'), undefined, 'updater settings stay hidden outside a Desktop installation');
  action('Cancel').click();
  workbench.updateContext('rocketbrain.desktopUpdaterAvailable', true);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'updates' });
  assert.ok(action('Updates'));
  assert.equal(field('Check IDE updates automatically').checked, true);
  assert.equal(field('Check IDE updates for').value, 'installed');
  field('Check IDE updates automatically').checked = false;
  field('Check IDE updates automatically').listeners.get('change')();
  field('Check IDE updates for').value = 'stable';
  field('Check IDE updates for').listeners.get('change')();
  action('Check for Updates').click(); await flush();
  assert.equal(checks.length, 0, 'unapplied channel choices are not silently ignored');
  action('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'updates' });
  field('Check IDE updates for').value = 'stable';
  field('Check IDE updates for').listeners.get('change')();
  action('Apply').click(); await flush();
  assert.deepEqual(writes, [['rocketbrain.desktop.updateChannel', 'stable', 2]]);
  action('Check for Updates').click(); await flush();
  assert.deepEqual(checks, ['check']);
  action('OK').click(); await flush();
});

test('DataGrip System Settings exposes the project window policy in its expected tree location', async () => {
  const key = 'rocketbrain.datagrip.openProjectIn', writes = [];
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: selected => ({ defaultValue: selected === key ? 'ask' : undefined,
      userValue: undefined, workspaceValue: undefined }),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'system-settings-datagrip' });
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(dialog);
  const all = descendants(dialog);
  assert.ok(all.some(item => item.textContent === 'System Settings'));
  const policy = all.find(item => item.attributes.get('aria-label') === 'Open project in');
  assert.ok(policy);
  assert.equal(policy.value, 'ask');
  policy.value = 'newWindow'; policy.listeners.get('change')();
  all.find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[key, 'newWindow', 2]]);
});

test('Java System Settings saves the project window policy from its expected tree location', async () => {
  const key = 'rocketbrain.java.openProjectIn', writes = [];
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: selected => ({ defaultValue: selected === key ? 'ask' : undefined,
      userValue: undefined, workspaceValue: undefined }),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'system-settings-java' });
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(dialog);
  const all = descendants(dialog);
  assert.ok(all.some(item => item.textContent === 'System Settings'));
  const policy = all.find(item => item.attributes.get('aria-label') === 'Open project in');
  assert.ok(policy);
  assert.equal(policy.value, 'ask');
  policy.value = 'thisWindow'; policy.listeners.get('change')();
  all.find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[key, 'thisWindow', 2]]);
});

test('Java System Settings project directory stages Browse, validates, saves, and reopens at application scope', async () => {
  const key = 'rocketbrain.java.newProject.defaultParent', stored = new Map(), writes = [], picks = [];
  const configurationService = {
    keys: () => ({ default: [key, 'rocketbrain.java.openProjectIn', 'window.restoreWindows'] }),
    inspect: selected => ({ defaultValue: selected === key ? '' : selected === 'window.restoreWindows' ? 'all' : 'ask',
      userValue: stored.get(selected), workspaceValue: undefined }),
    getValue: selected => stored.get(selected),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); stored.set(selected, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService,
    fileDialogService: { async showOpenDialog(options) {
      picks.push(options); return [{ fsPath: 'C:\\SelectedProjects' }];
    } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const field = () => all().find(item => item.attributes.get('aria-label') === 'Default project directory');
  const button = label => all().find(item => item.tag === 'button' && item.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.deepEqual(all().filter(item => item.className === 'rb-settings-section-heading').map(item => item.textContent),
    ['Project', 'Files']);
  assert.equal(field().value, '');
  button('Browse…').click(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(picks)), [{ title: 'Default project directory',
    canSelectFiles: false, canSelectFolders: true, canSelectMany: false }]);
  assert.equal(field().value, 'C:\\SelectedProjects');
  button('Cancel').click();
  assert.deepEqual(writes, [], 'Cancel must discard the selected folder');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.equal(field().value, '');
  field().value = 'relative/projects'; field().listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [], 'a relative path must not be stored');
  field().value = 'C:\\SavedProjects'; field().listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'C:\\SavedProjects', 2]], 'the directory persists at application scope');
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.equal(field().value, 'C:\\SavedProjects', 'reopening reads the saved value');
  button('Cancel').click();
  const database = createWorkbench('datagrip', false, 1, [], { configurationService });
  await database.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-datagrip' });
  const dir = descendants(database.root.querySelector('.rb-settings-backdrop')?.children[0])
    .find(item => item.attributes.get('aria-label') === 'Default project directory');
  assert.deepEqual([dir.value, dir.disabled], ['', true], 'the Java default stays out of DataGrip');
});

test('System Settings stages one app-wide startup restore setting across Java and DataGrip', async () => {
  const key = 'window.restoreWindows', user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [key, 'rocketbrain.java.openProjectIn', 'rocketbrain.datagrip.openProjectIn'] }),
    inspect: selected => ({ defaultValue: selected === key ? 'all' : 'ask', userValue: user.get(selected) }),
    getValue: selected => user.get(selected) ?? (selected === key ? 'all' : 'ask'),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); user.set(selected, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const field = (workbench) => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
    .find(item => item.attributes.get('aria-label') === 'Reopen projects on startup');
  const projectSection = (workbench) => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
    .filter(item => item.className === 'rb-settings-section-heading').map(item => item.textContent);
  const action = (workbench, label) => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
    .find(item => item.tag === 'button' && item.textContent === label);
  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.deepEqual(projectSection(java), ['Project', 'Files']);
  assert.equal(field(java).checked, true);
  assert.equal(field(java).disabled, false);
  field(java).checked = false; field(java).listeners.get('change')();
  action(java, 'Cancel').click();
  assert.deepEqual(writes.filter(([selected]) => selected === key), []);
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.equal(field(java).checked, true);
  field(java).checked = false; field(java).listeners.get('change')();
  action(java, 'Apply').click(); await flush();
  assert.deepEqual(writes.filter(([selected]) => selected === key), [[key, 'none', 2]]);
  const database = createWorkbench('datagrip', false, 1, [], { configurationService });
  await database.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-datagrip' });
  assert.deepEqual(projectSection(database), ['Project', 'Files']);
  assert.equal(field(database).checked, false);
  field(database).checked = true; field(database).listeners.get('change')();
  action(database, 'Apply').click(); await flush();
  assert.deepEqual(writes.filter(([selected]) => selected === key), [[key, 'none', 2], [key, 'all', 2]]);
});

test('Appearance settings stage View changes, Apply persists them, and View keeps the page in sync', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  await flush();
  assert.equal(workbench.activityBarVisible, true);
  assert.ok(workbench.menus.some(row => row.item.command?.id === 'rocketbrain.desktop.appearanceSettings'));
  await workbench.commands.executeCommand('rocketbrain.desktop.appearanceSettings');
  assert.equal(field('Compact mode').checked, false);
  assert.equal(field('Show tool window bars').checked, true);
  field('Compact mode').checked = true; field('Compact mode').listeners.get('change')();
  field('Show tool window bars').checked = false; field('Show tool window bars').listeners.get('change')();
  button('Cancel').click();
  assert.equal(workbench.root.classList.contains('rb-compact-mode'), false);
  assert.equal(workbench.activityBarVisible, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.compactMode'), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  field('Compact mode').checked = true; field('Compact mode').listeners.get('change')();
  field('Show tool window bars').checked = false; field('Show tool window bars').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply keeps Settings open');
  assert.equal(workbench.root.classList.contains('rb-compact-mode'), true);
  assert.equal(workbench.activityBarVisible, false);
  assert.equal(profileStorage.get('rocketbrain.workbench.compactMode'), 'true');
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), 'true');
  button('Cancel').click();

  const restoredApplied = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restoredApplied.root.classList.contains('rb-compact-mode'), true);
  assert.equal(restoredApplied.activityBarVisible, false);

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleCompactMode');
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field('Compact mode').checked, false);
  assert.equal(field('Show tool window bars').checked, true);
  button('Cancel').click();
  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.root.classList.contains('rb-compact-mode'), false);
  assert.equal(restored.activityBarVisible, true);
});

test('Project and Database option menu setting applies until Escape or focus changes', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') ===
    'Keep popups open for toggle items');
  const settingsButton = label => descendants(dialog()).find(element => element.tag === 'button' &&
    element.textContent === label);
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const groupTabs = () => menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0];
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  settingsButton('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.keepPopupsOpenForToggleItems.v1'), false);
  options.click(); groupTabs().click();
  assert.equal(menu(), undefined, 'Cancel keeps the previous close-on-toggle behavior');

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  field().checked = true; field().listeners.get('change')();
  settingsButton('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply keeps Settings open');
  assert.equal(profileStorage.get('rocketbrain.workbench.keepPopupsOpenForToggleItems.v1'), 'true');
  settingsButton('OK').click();
  options.click();
  groupTabs().click();
  assert.ok(menu());
  assert.equal(groupTabs().attributes.get('aria-checked'), 'true');
  groupTabs().click();
  assert.equal(groupTabs().attributes.get('aria-checked'), 'false');
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(menu(), undefined);
  options.click();
  workbench.documentListeners.get('focusin')({ target: workbench.part('workbench.parts.editor') });
  assert.equal(menu(), undefined, 'focus leaving the popup closes it');

  const restored = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  if (!restored.visible.has(0)) { restored.button('Project').click(); await flush(); }
  const restoredOptions = restored.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredOptions.click();
  const restoredMenu = restored.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const restoredGroup = restoredMenu.children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0];
  restoredGroup.click();
  assert.equal(restored.root.children.includes(restoredMenu), true,
    'the setting survives a new workbench window');

  const database = createWorkbench('datagrip', false, 1, [], {
    profileStorage, sidebarPaneTitles: ['Database Explorer'],
  });
  await flush();
  const dbOptions = database.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  dbOptions.click();
  const dbMenu = database.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(dbMenu.children.find(child => (child.children[0] ?? child).textContent === 'Show Toolbar'), undefined,
    'DataGrip 2026.3 has no Database Explorer toolbar toggle in Options');
  database.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  const bar = database.header.children.find(group => group.className === 'rb-database-top-tools');
  bar.listeners.get('contextmenu')({ clientX: 300, clientY: 40,
    preventDefault() {}, stopPropagation() {} });
  const barMenu = database.root.children.find(child => child.className.includes('rb-database-bar-context-menu'));
  const names = barMenu.children[0];
  names.click();
  assert.equal(database.root.children.includes(barMenu), true);
  assert.equal(names.attributes.get('aria-checked'), 'true');
  database.documentListeners.get('focusin')({ target: database.part('workbench.parts.editor') });
  assert.equal(database.root.children.includes(barMenu), false);
});

test('Appearance moves the actual main menu among merged, separate, and hamburger positions', async () => {
  const profileStorage = new Map();
  let visibility = 'visible';
  let workbench;
  const configurationService = {
    keys: () => ({ default: [] }), inspect: () => ({}),
    getValue: key => key === 'window.menuBarVisibility' ? visibility : undefined,
    async updateValue(key, value, target) {
      assert.equal(key, 'window.menuBarVisibility'); assert.equal(target, 2);
      visibility = value;
    },
  };
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage, configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = () => find(element => element.attributes.get('aria-label') === 'Main menu');
  const placementKey = 'rocketbrain.workbench.mainMenuPlacement.v1';
  assert.equal(workbench.root.classList.contains('rb-main-menu-merge'), true);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.deepEqual(field().children.map(option => option.textContent),
    ['Hide under Hamburger Button', 'Merge with Main Toolbar', 'Show above Main Toolbar']);
  assert.equal(field().value, 'hamburger');
  field().value = 'above'; field().listeners.get('change')();
  button('Cancel').click();
  assert.equal(profileStorage.has(placementKey), false);
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field().value, 'hamburger', 'Cancel restores the project hamburger default');
  field().value = 'above'; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply leaves Settings open');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true);
  assert.equal(profileStorage.get(placementKey), 'above');
  assert.equal(visibility, 'visible');
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  const restarted = createWorkbench('intellij', false, 1, [], { profileStorage, configurationService });
  assert.equal(restarted.root.classList.contains('rb-main-menu-above'), true,
    'the separate menu row survives a new window');

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  field().value = 'hamburger'; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.equal(visibility, 'visible', 'the button opens the menu of the title bar, which stays');
  assert.equal(workbench.root.classList.contains('rb-home-compact-menu'), true);
  assert.equal(profileStorage.get(placementKey), 'hamburger');
  field().value = 'merge'; field().listeners.get('change')();
  button('OK').click(); await flush();
  assert.equal(workbench.root.classList.contains('rb-home-compact-menu'), false);
  assert.equal(workbench.root.classList.contains('rb-main-menu-merge'), true);
  assert.equal(profileStorage.get(placementKey), 'merge');

  const placementSubmenu = workbench.menuRegistry.getMenuItems('appearance')
    .find(item => item.title === 'Main Menu' && item.submenu);
  assert.equal(placementSubmenu.submenu.id, 'RocketbrainMainMenuPlacementMenu');
  const placementActions = workbench.menuRegistry.getMenuItems(placementSubmenu.submenu)
    .filter(item => item.command?.id?.startsWith('rocketbrain.desktop.') && item.command.toggled);
  assert.deepEqual(placementActions.map(item => item.command.title),
    ['Hide under Hamburger Button', 'Merge with Main Toolbar', 'Show above Main Toolbar']);
  assert.deepEqual(placementActions.map(item => item.command.toggled.serialize()),
    ['rocketbrain.mainMenuPlacement == hamburger', 'rocketbrain.mainMenuPlacement == merge',
      'rocketbrain.mainMenuPlacement == above']);
  await workbench.commands.executeCommand('rocketbrain.desktop.showMainMenuAbove');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true);
  assert.equal(workbench.contextValue('rocketbrain.mainMenuPlacement'), 'above');
  assert.equal(profileStorage.get(placementKey), 'above');
  await workbench.commands.executeCommand('rocketbrain.desktop.showMainMenuAbove');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true,
    'choosing the selected menu placement again leaves it selected');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideMainMenuUnderHamburger');
  assert.equal(workbench.root.classList.contains('rb-home-compact-menu'), true);
  assert.equal(workbench.contextValue('rocketbrain.mainMenuPlacement'), 'hamburger');
  await workbench.commands.executeCommand('rocketbrain.desktop.mergeMainMenu');
  assert.equal(workbench.root.classList.contains('rb-main-menu-merge'), true);
  assert.equal(visibility, 'visible');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field().value, 'merge', 'the View menu and Settings use the same state');
  button('Cancel').click();
});

test('Java Home starts with compact title and hamburger opens the native File menu', async () => {
  const home = createWorkbench('intellij', false, 0);
  const left = home.part('workbench.parts.titlebar').children[0].children[0];
  const controls = left.querySelector('.rb-home-title-controls');
  const menuButton = controls.children[1];
  const nativeMenu = home.root.ownerDocument.createElement('div');
  const fileButton = home.root.ownerDocument.createElement('button');
  nativeMenu.className = 'menubar';
  fileButton.className = 'menubar-menu-button';
  let opens = 0;
  home.root.ownerDocument.defaultView.MouseEvent = class {
    constructor(type, options) {this.type = type; Object.assign(this, options);}
  };
  fileButton.dispatchEvent = event => {if (event.type === 'mousedown') opens++; return true;};
  nativeMenu.append(fileButton);
  left.append(nativeMenu);

  assert.equal(home.root.classList.contains('rb-home-compact-menu'), true);
  assert.equal(controls.children[2].textContent, 'Rocketbrain Home');
  assert.equal(menuButton.attributes.get('aria-label'), 'Main Menu');
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /rb-home-title-controls\s*\{[^}]*-webkit-app-region:\s*no-drag/,
    'the native titlebar must deliver clicks to the Home hamburger');
  assert.match(css, /rb-home-menu-expanded[\s\S]*?\.menubar\s*\{\s*margin-inline-start:\s*34px;/,
    'the expanded File entry must cover the original Home hamburger pointer position');
  assert.match(css, /rb-home-menu-expanded[\s\S]*?\.menubar-menu-button:first-child\s*\{\s*min-width:\s*48px;/);
  menuButton.click(); await flush();
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), true);
  assert.equal(opens, 1, 'the hamburger opens the existing File menu');
  home.documentListeners.get('click')({target: home.root});
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), false,
    'clicking outside the File menu restores the compact Home header');
  menuButton.click();
  home.documentListeners.get('keyup')({key: 'Escape'});
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), false,
    'Escape restores the compact Home header');
  home.updateContext('workspaceFolderCount', 1);
  assert.equal(home.root.classList.contains('rb-home-compact-menu'), true);
  assert.equal(controls.children[2].hidden, true, 'opening a project removes the Home title');
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), false);

  const custom = createWorkbench('intellij', false, 0, [], {
    profileStorage: new Map([['rocketbrain.workbench.mainMenuPlacement.v1', 'merge']]),
  });
  assert.equal(custom.root.classList.contains('rb-home-compact-menu'), false,
    'an explicit View menu choice takes precedence over the Home default');
});

test('opened Java and Database projects use the native File menu in the top left without Home actions', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const project = createWorkbench(mode, false, 1);
    const left = project.part('workbench.parts.titlebar').children[0].children[0];
    const controls = left.querySelector('.rb-home-title-controls');
    const doc = project.root.ownerDocument;
    const menu = doc.createElement('div');
    menu.className = 'menubar';
    const file = doc.createElement('button');
    file.className = 'menubar-menu-button';
    menu.append(file);
    left.append(menu);
    const events = [];
    doc.defaultView.MouseEvent = class { constructor(type, options) { Object.assign(this, options, { type }); } };
    file.dispatchEvent = event => { events.push([event.type, event.button, event.bubbles]); return true; };
    assert.equal(project.root.classList.contains('rb-home-compact-menu'), true, mode);
    assert.equal(controls.children[2].hidden, true);
    assert.equal(project.contextValue('rocketbrain.mainMenuPlacement'), 'hamburger');
    assert.equal(project.contextValue('rocketbrain.homeFileMenu'), false);
    controls.children[1].click(); await flush();
    assert.deepEqual(events, [['mousedown', 0, true], ['mouseup', 0, true]]);
    project.updateContext('inDebugMode', true);
    assert.equal(project.root.classList.contains('rb-home-menu-expanded'), true);
    project.documentListeners.get('keyup')({ key: 'Escape' });
    assert.equal(project.root.classList.contains('rb-home-menu-expanded'), false);
    for (const placement of ['hamburger', 'merge', 'above']) {
      const saved = createWorkbench(mode, false, 1, [], { profileStorage: new Map([
        ['rocketbrain.workbench.mainMenuPlacement.v1', placement],
      ]) });
      assert.equal(saved.root.classList.contains('rb-home-compact-menu'), placement === 'hamburger');
      assert.equal(saved.root.classList.contains('rb-main-menu-above'), placement === 'above');
    }
    const key = `rocketbrain.workbench.layout.${mode === 'intellij' ? 'java' : 'database'}`;
    const custom = createWorkbench(mode, false, 1, [], { profileStorage: new Map([[key, 'custom']]) });
    assert.equal(custom.root.classList.contains('rb-home-compact-menu'), true,
      'a hidden or moved tool window does not change the main menu presentation');
    assert.equal(custom.profileStorage.get(key), 'custom');
  }
});

test('Home Reload All refreshes clean text models and preserves dirty edits', async () => {
  const calls = [], warnings = [];
  const resource = name => ({scheme: 'file', path: `/project/${name}`, toString() {return `file:///project/${name}`;}});
  const clean = {resource: resource('Clean.java'), isResolved: () => true, isDirty: () => false};
  const dirty = {resource: resource('Dirty.java'), isResolved: () => true, isDirty: () => true};
  const remote = {resource: {scheme: 'untitled'}, isResolved: () => true, isDirty: () => false};
  const event = () => ({dispose() {}});
  const files = {models: [], onDidResolve: event, onDidChangeDirty: event,
    onDidSave: event, onDidRevert: event, onDidRemove: event, onDidSaveError: event,
    async resolve(uri, options) {calls.push(['resolve', uri.path, options]);}};
  const workbench = createWorkbench('intellij', false, 0, [], {
    expireCommandAccessorAfterDispatch: true,
    textFileService: {files},
    notificationService: {error: assert.fail, info() {}, warn: text => warnings.push(text)},
    refreshExplorer: () => calls.push(['refresh']),
  });
  files.models.push(clean, dirty, remote);
  const result = await workbench.commands.executeCommand('rocketbrain.desktop.homeReloadAllFromDisk');
  assert.equal(result.reloaded, 1);
  assert.equal(result.skippedDirty, 1);
  assert.equal(result.failed, 0);
  assert.deepEqual(calls.map(call => call[0]), ['resolve', 'refresh']);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.project.refresh'),
    'the Project tree reads the disk again');
  assert.equal(calls[0][1], '/project/Clean.java');
  assert.equal(calls[0][2].reload.async, false);
  assert.equal(calls[0][2].forceReadFromFile, true);
  assert.deepEqual(warnings, []);

  files.models = [];
  calls.length = 0;
  const empty = await workbench.commands.executeCommand('rocketbrain.desktop.homeReloadAllFromDisk');
  assert.equal(empty.reloaded, 0);
  assert.deepEqual(calls, [['refresh']], 'the empty Home refreshes without a modal or a file revert');
});

test('Java Home File menu follows its observed routes without leaking workspace or DataGrip entries', async () => {
  const home = createWorkbench('intellij', false, 0);
  const visible = (workbench, id) => workbench.menuRegistry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const labels = rows => Array.from(rows, item => item.submenu ? item.title : item.command?.title).filter(Boolean);
  assert.equal(home.contextValue('rocketbrain.homeFileMenu'), true);
  assert.deepEqual(labels(visible(home, 'file')), [
    'New', 'Open…', 'Recent Projects', 'Connect to Remote…', 'Settings…',
    'Project Structure…', 'Plugins…', 'File Properties', 'Local History',
    'Save All', 'Reload All from Disk', 'Repair IDE…', 'Invalidate Caches…',
    'Manage IDE Settings', 'New Projects Setup', 'Save File as Template…',
    'Export', 'Print…', 'Power Save Mode', 'Exit'
  ]);
  const history = visible(home, 'file').find(item => item.title === 'Local History');
  assert.equal(history.submenu.id, 'RocketbrainHomeLocalHistoryMenu');
  const historyChildren = visible(home, history.submenu);
  assert.deepEqual(historyChildren.map(item => item.command?.title),
    ['History…', 'Show History for Project…', 'Recent Changes', 'Put Label…'],
    'Home Local History retains the four observed routes in their original order');
  assert.deepEqual(historyChildren.map(item => item.group),
    ['01_file', '02_project', '02_project', '02_project'],
    'the disabled file history row is separated from the project actions');
  assert.equal(historyChildren[2].command?.id, 'rocketbrain.desktop.homeLocalHistoryRecentChanges',
    'Home recent changes requires its observed left-pane history tool window');
  for (const row of historyChildren) {
    assert.equal(row.command?.precondition?.evaluate({ getValue: () => undefined }), false,
      `${row.command?.title} stays disabled until the original dialog and action are implemented`);
  }
  const exportMenu = visible(home, 'file').find(item => item.title === 'Export');
  assert.equal(exportMenu.submenu.id, 'RocketbrainHomeExportMenu',
    'the observed Export arrow remains visible');
  const exportChildren = visible(home, exportMenu.submenu);
  assert.deepEqual(exportChildren.map(item => item.command?.title),
    ['Files or Selection to HTML…', 'Project to Eclipse…'],
    'the Home submenu contains the two observed export routes in order');
  assert.deepEqual(exportChildren.map(item => item.command?.id),
    ['rocketbrain.desktop.exportFilesToHtml', 'rocketbrain.desktop.exportProjectToEclipse']);
  const reload = visible(home, 'file').find(item => item.command?.title === 'Reload All from Disk');
  assert.equal(reload.command.precondition, undefined,
    'Reload All from Disk is enabled for the observed empty Home');
  const unavailable = ['Save File as Template…',
    'Print…', 'Power Save Mode'];
  for (const title of unavailable) {
    const row = visible(home, 'file').find(item => item.command?.title === title);
    assert.ok(row && !row.command.precondition.evaluate({ getValue: () => undefined }),
      `${title} is visible but disabled until its observed behavior is implemented`);
  }
  const fileGroups = visible(home, 'file').map(item => item.group);
  assert.equal(fileGroups.findIndex(group => group === '04_history'), 8,
    'Home Local History sits after File Properties as its own group');
  assert.ok(fileGroups.indexOf('07_export') > fileGroups.indexOf('06_setup'));
  assert.equal(visible(home, { id: 'RocketbrainFileNewMenu' })
    .some(item => item.command?.id === 'rocketbrain.desktop.newDataSourceDialog'), false);
  assert.equal(visible(home, { id: 'RocketbrainFileNewMenu' })
    .some(item => item.command?.id === 'workbench.action.files.newUntitledFile'), false);
  const homeNavigate = visible(home, 'main').filter(item => item.submenu === 'go');
  assert.equal(homeNavigate.length, 1, 'the empty Home keeps one Navigate root');
  assert.deepEqual(JSON.parse(JSON.stringify(homeNavigate[0].title)),
    { value: 'Navigate', original: 'Go', mnemonicTitle: '&&Navigate' },
    'Code OSS requires a structured root title to render it in the actual menubar');
  assert.equal(visible(home, 'main').some(item => item.submenu?.id === 'RocketbrainVcsMenu'), false,
    'the Home header omits the project VCS root');

  await home.commands.executeCommand('rocketbrain.desktop.pluginsDialog');
  assert.ok(home.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.desktop.settingsDialog' &&
    event[2]?.page === 'plugins'), 'Home File > Plugins opens the existing Plugins settings page');
  home.updateContext('workspaceFolderCount', 1);
  assert.equal(home.contextValue('rocketbrain.homeFileMenu'), false);
  const projectNew = visible(home, 'file').find(item => item.title === 'New');
  assert.ok(visible(home, projectNew.submenu).some(item => item.command?.id === 'rocketbrain.java.projectFromExistingSources'),
    'the project File > New keeps the recorded Project from Existing Sources route');
  assert.equal(visible(home, 'file').some(item => item.command?.id === 'rocketbrain.java.importProject'), false,
    'IntelliJ IDEA 2026.3 has no File > Import Project row');
  assert.ok(visible(home, 'file').some(item => item.command?.id === 'rocketbrain.desktop.pluginsDialog'),
    'the recorded project File also has Plugins…');

  const database = createWorkbench('datagrip', false, 0);
  assert.equal(database.contextValue('rocketbrain.homeFileMenu'), false);
  assert.ok(visible(database, 'file').some(item => item.command?.id === 'rocketbrain.desktop.dataSourcesDialog'));
  assert.ok(visible(database, { id: 'RocketbrainFileNewMenu' })
    .some(item => item.command?.id === 'rocketbrain.desktop.newDataSourceDialog'));
});

test('Java Home View follows the observed menu hierarchy while preserving project and Database View', () => {
  const home = createWorkbench('intellij', false, 0);
  const project = createWorkbench('intellij', false, 1);
  const database = createWorkbench('datagrip', false, 0);
  const visible = (workbench, id) => workbench.menuRegistry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const labels = rows => Array.from(rows, item => item.submenu ? item.title : item.command?.title);
  const homeView = visible(home, 'view');
  assert.deepEqual(labels(homeView), [
    'Tool Windows', 'Appearance', 'Quick Definition', 'Show Sibling Methods',
    'Quick Type Definition', 'Show Bytecode', 'Recent Locations', 'Recent Files',
    'Recently Changed Files', 'Recent Changes', 'Quick Switch Scheme',
    'Reset Font Size in All Editors', 'Bidi Text Base Direction',
  ]);
  assert.equal(homeView[10].command.id, 'rocketbrain.desktop.quickSwitchScheme',
    'the original Home Quick Switch Scheme is a direct command, not a submenu');
  assert.equal(homeView[6].command.id, 'rocketbrain.desktop.homeRecentLocations');
  assert.equal(homeView[7].command.id, 'rocketbrain.desktop.homeRecentFiles');
  assert.equal(homeView[6].command.precondition, undefined,
    'Home Recent Locations opens its own centered popup');
  assert.equal(homeView.find(item => item.title === 'Appearance').submenu.id,
    'RocketbrainHomeAppearanceMenu');
  const disabled = ['Quick Definition', 'Show Sibling Methods', 'Quick Type Definition',
    'Show Bytecode', 'Recently Changed Files', 'Recent Changes',
    'Reset Font Size in All Editors'];
  for (const title of disabled) {
    const item = homeView.find(row => row.command?.title === title);
    assert.equal(item.command.precondition.evaluate({ getValue: () => undefined }), false,
      `${title} has no empty-Home implementation`);
  }
  const appearance = visible(home, homeView[1].submenu);
  assert.deepEqual(labels(appearance), [
    'Enter Distraction Free Mode', 'Enter Zen Mode', 'Enter Full Screen',
    'Enter Presentation Mode', 'Compact Mode', 'IDE Zoom…',
    'Presentation Assistant', 'Main Menu', 'Toolbar', 'Navigation Bar',
    'Tool Window Bars', 'Status Bar', 'Status Bar Widgets',
  ]);
  assert.equal(appearance.find(item => item.title === 'Navigation Bar').submenu.id,
    'RocketbrainNavigationBarPlacementMenu');
  const mainMenu = visible(home, appearance.find(item => item.title === 'Main Menu').submenu);
  assert.deepEqual(labels(mainMenu), [
    'Hide Hamburger Button When Menu Bar Is Visible', 'Merge with Main Toolbar',
    'Show above Main Toolbar',
  ]);
  assert.equal(mainMenu[0].command.precondition.evaluate({ getValue: () => undefined }), false,
    'the original conditional hamburger toggle stays disabled until its behavior is implemented');
  assert.equal(mainMenu[0].command.icon.id, 'check');
  assert.equal(mainMenu[1].command.id, 'rocketbrain.desktop.mergeMainMenu');
  assert.equal(mainMenu[2].command.id, 'rocketbrain.desktop.showMainMenuAbove');
  const bidi = visible(home, homeView.at(-1).submenu);
  assert.deepEqual(labels(bidi), ['Content Based', 'Left to Right', 'Right to Left']);
  for (const item of bidi) assert.equal(item.command.precondition.evaluate({ getValue: () => undefined }), false);
  assert.equal(bidi[0].command.icon.id, 'check');
  for (const [workbench, recorded] of [[project, true], [database, false]]) {
    const view = visible(workbench, 'view');
    assert.ok(view.some(item => item.title === 'Appearance' && item.submenu === 'appearance'),
      'project and Database keep the Appearance submenu');
    assert.equal(view.some(item => item.title === 'Bidi Text Base Direction'), recorded,
      'Bidi Text Base Direction appears only where the original project View shows it');
  }
});

test('Java Home opens centered Quick Switch and empty Recent popups', async () => {
  const home = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const popup = () => home.root.querySelector('.rb-home-popup-backdrop');
  const options = element => descendants(element).filter(child => child.tag === 'button');

  await home.commands.executeCommand('rocketbrain.desktop.quickSwitchScheme');
  assert.equal(popup()?.children[0].attributes.get('role'), 'menu');
  assert.equal(popup()?.children[0].attributes.get('aria-label'), 'Quick Switch Scheme');
  const switchRows = options(popup());
  assert.deepEqual(switchRows.map(row => row.textContent), [
    '1  Theme', '2  Editor Color Scheme', '3  Code Style Scheme', '4  Keymap',
    '5  View Mode', '6  Layout', '7  Zoom',
  ]);
  assert.deepEqual(switchRows.map(row => row.disabled), [false, true, true, false, false, false, false]);
  assert.equal(switchRows[1].title, 'Editor Color Scheme',
    'a clipped label remains available in the narrow original-sized popup');
  popup().listeners.get('keydown')({ key: '1', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(popup()?.children[0].attributes.get('aria-label'), 'Quick Switch Theme');
  assert.equal(options(popup()).filter(row => row.disabled).length, 6,
    'unbundled JetBrains-specific themes remain visible but unavailable');
  popup().listeners.get('keydown')({ key: '1', preventDefault() {}, stopPropagation() {} });
  assert.ok(popup(), 'an unsupported theme does not open an unrelated picker');
  popup().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);
  assert.equal(home.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.selectTheme'), false,
    'Home Theme does not fall back to the Code OSS top picker');

  await home.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  const files = popup()?.children[0];
  assert.equal(files?.attributes.get('aria-label'), 'Recent Files');
  assert.equal(files?.attributes.get('role'), 'dialog');
  assert.equal(descendants(files).find(element => element.className === 'rb-home-recent-empty')?.textContent,
    'No recent files');
  assert.equal(descendants(files).find(element => element.attributes.get('aria-label') === 'Show edited only')?.type,
    'checkbox');
  const links = options(files);
  assert.deepEqual(links.map(link => link.children[0]?.textContent),
    ['Local History', 'Project', 'Terminal', 'Notifications', 'Recent Locations']);
  assert.ok(links.every(link => link.children[0]?.className === 'rb-home-recent-link-label'),
    'each sidebar label has its own shrinkable one-line slot');
  assert.equal(links.at(-1).children[1]?.textContent, 'Ctrl+Shift+E');
  assert.equal(links[0].disabled, true, 'Local History stays visibly unavailable without its real view');
  links.at(-1).click();
  assert.equal(popup()?.children[0].attributes.get('aria-label'), 'Recent Locations');
  assert.equal(descendants(popup()).find(element => element.className === 'rb-home-recent-empty')?.textContent,
    'No matching items found.');
  popup().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);

  await home.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  assert.equal(popup()?.children[0].attributes.get('aria-label'), 'Recent Locations');
  popup().listeners.get('click')({ target: popup() });
  assert.equal(popup(), undefined, 'clicking outside closes the popup');

  home.updateContext('workspaceFolderCount', 1);
  await home.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  await flush();
  assert.equal(popup(), undefined);
  assert.ok(home.root.children.some(child => child.className === 'rb-switcher rb-recent-files show-file-icons'),
    'outside Home, Ctrl+E opens the Recent Files of a project even before it has a folder');

  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-home-switch-popup\s*\{\s*width:\s*160px;\s*max-width:[^;]+;\s*min-width:\s*0/);
  assert.match(css, /\.rb-home-switch-item\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(css, /\.rb-home-recent-files\s*\{\s*width:\s*500px;\s*height:\s*350px/);
  assert.match(css, /\.rb-home-recent-locations\s*\{\s*width:\s*700px;\s*height:\s*500px/);
  assert.match(css, /\.rb-home-recent-link-label\s*\{[^}]*white-space:\s*nowrap/);
});

test('Java project Recent Files uses real editor history, skips stale files, and opens the previous file', async () => {
  const uri = path => ({ scheme: 'file', path, fsPath: path, toString: () => `file://${path}` });
  const app = uri('/project/src/App.java'), greeter = uri('/project/src/Greeter.java');
  const missing = uri('/project/src/Missing.java'), outside = uri('/other/Outside.java');
  const settings = {
    workspaceFolders: [{ uri: uri('/project') }], activeEditor: { resource: greeter },
    activeTextEditorControl: { getModel: () => ({ uri: greeter }),
      getPosition: () => ({ lineNumber: 3, column: 7 }) },
    editorHistory: { getHistory: () => [{ resource: greeter }, { resource: app },
      { resource: app }, { resource: outside }, { resource: missing }] },
    isInsideWorkspace: resource => resource.path.startsWith('/project/'),
    fileService: { onDidFilesChange: () => ({ dispose() {} }),
      async exists(resource) { return resource !== missing; } },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const popup = () => workbench.root.children.find(child => child.className === 'rb-switcher rb-recent-files show-file-icons');
  const key = (value, more = {}) => workbench.windowListeners.get('keydown')({ key: value,
    preventDefault() {}, stopImmediatePropagation() {}, ...more });
  const lists = () => popup().children.find(child => child.className === 'rb-switcher-body').children;
  const names = list => list.children.map(row => row.attributes.get('aria-label')).filter(Boolean);
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  assert.deepEqual(names(lists()[1]), ['Greeter.java', 'App.java', 'Outside.java']);
  assert.equal(lists()[1].children[1].attributes.get('aria-selected'), 'true', 'the previous file is selected initially');
  assert.equal(popup().children.at(-1).title, '/project/src');
  // Find, Run, Debug and Build are there only while they have a button, and Commit only with a Git repository.
  assert.deepEqual(names(lists()[0]), ['Terminal', 'Project', 'Problems', 'Structure', 'Services', 'Version Control', 'Bookmarks',
    'Coverage', 'Notifications', 'TODO', 'Recent Locations']);
  key('p'); key('p');
  assert.deepEqual(names(lists()[1]), ['App.java'], 'typed letters keep the files that have them');
  key('Escape');
  assert.equal(lists()[1].children.length, 3, 'Escape takes the typed letters away first');
  key('e', { ctrlKey: true, code: 'KeyE' });
  assert.equal(lists()[1].children[0].textContent, 'No recent files', 'nothing was edited yet');
  key('e', { ctrlKey: true, code: 'KeyE' });
  key('Home'); key('ArrowDown'); key('Enter'); await flush();
  assert.equal(popup(), undefined);
  assert.equal(workbench.events.findLast(event => event[0] === 'open-editor')[1].resource, app);

  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  key('ArrowUp'); key('Enter'); await flush();
  assert.equal(workbench.events.findLast(event => event[0] === 'open-editor')[1].resource, greeter);
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  key('Escape'); assert.equal(popup(), undefined);
});

test('Java project Recent Locations records a real editor switch and opens its saved cursor with a five-line preview', async () => {
  const uri = path => ({ scheme: 'file', path, toString: () => `file://${path}` });
  const app = uri('/project/src/App.java'), greeter = uri('/project/src/Greeter.java');
  const listeners = new Set();
  const editor = (resource, line, column) => ({ getModel: () => ({ uri: resource }),
    getPosition: () => ({ lineNumber: line, column }),
    onDidChangeCursorPosition: () => ({ dispose() {} }) });
  const settings = {
    workspaceFolders: [{ uri: uri('/project') }], activeEditor: { resource: app },
    activeTextEditorControl: editor(app, 4, 8),
    onDidActiveEditorChange(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; },
    isInsideWorkspace: resource => resource.path.startsWith('/project/'),
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile(resource, options) {
      assert.equal(resource, app); assert.equal(options.limits.size, 128 * 1024);
      return { value: { toString: () => 'class App {\n  void main() {\n    Greeter g;\n    g.hello();\n  }\n}' } };
    } },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  settings.activeEditor = { resource: greeter };
  settings.activeTextEditorControl = editor(greeter, 2, 3);
  for (const listener of listeners) listener();
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  const popup = workbench.root.querySelector('.rb-home-popup-backdrop');
  const dialog = popup.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.match(dialog.className, /rb-project-recent-locations/);
  assert.equal(descendants(dialog).find(element => element.className === 'rb-home-recent-title').textContent,
    'Recent Locations (1)');
  const preview = descendants(dialog).find(element => element.className === 'rb-project-recent-preview');
  assert.equal(preview.textContent.split('\n').length, 5);
  popup.listeners.get('keydown')({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  await flush();
  const opened = workbench.events.findLast(event => event[0] === 'open-editor')[1];
  assert.equal(opened.resource, app);
  assert.equal(opened.options.selection.startLineNumber, 4);
  assert.equal(opened.options.selection.startColumn, 8);
});

test('Java project Recent Locations recovers a late editor control before and during a file switch', async () => {
  const uri = path => ({ scheme: 'file', path, toString: () => `file://${path}` });
  const app = uri('/project/src/App.java'), greeter = uri('/project/src/Greeter.java');
  const editor = (resource, line, column) => ({ getModel: () => ({ uri: resource }),
    getPosition: () => ({ lineNumber: line, column }),
    onDidChangeCursorPosition: () => ({ dispose() {} }), onDidChangeModel: () => ({ dispose() {} }) });
  for (const readiness of ['visible-event', 'timer', 'departing-control']) {
    const activeListeners = new Set(), visibleListeners = new Set();
    const settings = {
      workspaceFolders: [{ uri: uri('/project') }],
      onDidActiveEditorChange(listener) { activeListeners.add(listener); return { dispose() { activeListeners.delete(listener); } }; },
      onDidVisibleEditorsChange(listener) { visibleListeners.add(listener); return { dispose() { visibleListeners.delete(listener); } }; },
      isInsideWorkspace: resource => resource.path.startsWith('/project/'),
      fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile(resource) {
        assert.equal(resource.toString(), app.toString());
        return { value: { toString: () => 'class App {\n  void run() {}\n}' } };
      } },
    };
    const workbench = createWorkbench('intellij', false, 1, [], settings);
    settings.activeEditor = { resource: app };
    settings.activeTextEditorControl = undefined;
    for (const listener of activeListeners) listener();
    settings.activeTextEditorControl = editor(app, 4, 8);
    if (readiness === 'visible-event') for (const listener of visibleListeners) listener({ isExplicit: true });
    if (readiness === 'timer') await new Promise(resolve => setTimeout(resolve, 20));
    settings.activeEditor = { resource: greeter };
    if (readiness !== 'departing-control') settings.activeTextEditorControl = undefined;
    for (const listener of activeListeners) listener();
    settings.activeTextEditorControl = editor(greeter, 2, 3);
    for (const listener of visibleListeners) listener({ isExplicit: true });
    await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
    const dialog = workbench.root.querySelector('.rb-home-popup-backdrop').children[0];
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    assert.equal(descendants(dialog).find(element => element.className === 'rb-home-recent-title').textContent,
      'Recent Locations (1)', readiness);
    dialog.parentElement.listeners.get('keydown')({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
    await flush();
    const opened = workbench.events.findLast(event => event[0] === 'open-editor')[1];
    assert.equal(opened.resource.toString(), app.toString(), readiness);
    assert.equal(opened.options.selection.startLineNumber, 4, readiness);
    assert.equal(opened.options.selection.startColumn, 8, readiness);
    const diagnostics = await workbench.commands.executeCommand('rocketbrain.desktop.projectRecentDiagnostics');
    assert.equal(diagnostics.schemaVersion, 1);
    assert.equal(diagnostics.current.locations, 1);
    assert.ok(diagnostics.events.some(event => event.phase === 'active-change-before'));
    assert.doesNotMatch(JSON.stringify(diagnostics), /App\.java|Greeter\.java|\/project\/src/,
      'diagnostics contain states and counts only, never project paths');
    workbench.dispose();
  }
});

test('Java project Recent Locations preserves the departing file when its anchor changes before the active event', async () => {
  const uri = path => ({ scheme: 'file', path, toString: () => `file://${path}` });
  const app = uri('/project/src/App.java'), greeter = uri('/project/src/Greeter.java');
  const activeListeners = new Set(), visibleListeners = new Set();
  const editor = (resource, line, column) => ({ getModel: () => ({ uri: resource }),
    getPosition: () => ({ lineNumber: line, column }),
    onDidChangeCursorPosition: () => ({ dispose() {} }) });
  const settings = {
    workspaceFolders: [{ uri: uri('/project') }], activeEditor: { resource: app },
    activeTextEditorControl: editor(app, 4, 8),
    onDidActiveEditorChange(listener) { activeListeners.add(listener); return { dispose() { activeListeners.delete(listener); } }; },
    onDidVisibleEditorsChange(listener) { visibleListeners.add(listener); return { dispose() { visibleListeners.delete(listener); } }; },
    isInsideWorkspace: resource => resource.path.startsWith('/project/'),
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile() {
      return { value: { toString: () => 'class App {}' } };
    } },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  settings.activeEditor = { resource: greeter };
  settings.activeTextEditorControl = editor(greeter, 2, 3);
  for (const listener of visibleListeners) listener({ isExplicit: true });
  const early = await workbench.commands.executeCommand('rocketbrain.desktop.projectRecentDiagnostics');
  assert.equal(early.current.anchorId, early.current.activeId,
    'the new model replaced the anchor before the active-editor event');
  for (const listener of activeListeners) listener();
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  const popup = workbench.root.querySelector('.rb-home-popup-backdrop');
  const dialog = popup.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.equal(descendants(dialog).find(element => element.className === 'rb-home-recent-title').textContent,
    'Recent Locations (1)');
  popup.listeners.get('keydown')({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  await flush();
  const opened = workbench.events.findLast(event => event[0] === 'open-editor')[1];
  assert.equal(opened.resource.toString(), app.toString());
  assert.equal(opened.options.selection.startLineNumber, 4);
  assert.equal(opened.options.selection.startColumn, 8);
});

test('Java project Recent Locations Show edited only filters actual model edits and restores all rows', async () => {
  const uri = path => ({ scheme: 'file', path, toString: () => `file://${path}` });
  const app = uri('/project/src/App.java'), greeter = uri('/project/src/Greeter.java');
  const third = uri('/project/src/Third.java');
  const activeListeners = new Set();
  let contentChange;
  const editor = resource => ({ getModel: () => ({ uri: resource }),
    getPosition: () => ({ lineNumber: 4, column: 8 }),
    onDidChangeCursorPosition: () => ({ dispose() {} }),
    onDidChangeModelContent(listener) { contentChange = listener; return { dispose() {} }; } });
  const settings = {
    workspaceFolders: [{ uri: uri('/project') }], activeEditor: { resource: app },
    activeTextEditorControl: editor(app),
    onDidActiveEditorChange(listener) { activeListeners.add(listener); return { dispose() { activeListeners.delete(listener); } }; },
    isInsideWorkspace: resource => resource.path.startsWith('/project/'),
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile() {
      return { value: { toString: () => 'class Sample {}' } };
    } },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  contentChange({ changes: [{ text: 'edited' }] });
  settings.activeEditor = { resource: greeter }; settings.activeTextEditorControl = editor(greeter);
  for (const listener of activeListeners) listener();
  settings.activeEditor = { resource: third }; settings.activeTextEditorControl = editor(third);
  for (const listener of activeListeners) listener();
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  const popup = workbench.root.querySelector('.rb-home-popup-backdrop');
  const dialog = popup.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const title = descendants(dialog).find(element => element.className === 'rb-home-recent-title');
  const checkbox = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Show edited only');
  const rows = () => descendants(dialog).filter(element => element.className ===
    'rb-project-recent-row rb-project-recent-location');
  assert.equal(title.textContent, 'Recent Locations (2)');
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['Greeter.java', 'App.java']);
  checkbox.checked = true; checkbox.listeners.get('change')();
  assert.equal(title.textContent, 'Recent Locations (1)');
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['App.java']);
  checkbox.checked = false; checkbox.listeners.get('change')();
  assert.equal(title.textContent, 'Recent Locations (2)');
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['Greeter.java', 'App.java']);
  popup.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
});

test('Java project Recent Locations records explicit API jumps once per position, without listing ordinary cursor moves', async () => {
  const resource = { scheme: 'file', path: '/project/src/App.java',
    toString: () => 'file:///project/src/App.java' };
  let cursor;
  const settings = {
    workspaceFolders: [{ uri: { path: '/project' } }], activeEditor: { resource },
    activeTextEditorControl: { getModel: () => ({ uri: resource }),
      getPosition: () => ({ lineNumber: 4, column: 8 }),
      onDidChangeCursorPosition(listener) { cursor = listener; return { dispose() {} }; } },
    fileService: { onDidFilesChange: () => ({ dispose() {} }),
      async readFile() { return { value: { toString: () => 'class App {}' } }; } },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const move = (lineNumber, column, source, reason) => cursor({ position: { lineNumber, column }, source, reason });
  move(5, 1, 'keyboard', 3);
  move(10, 2, 'api', 3);
  move(5, 1, 'api', 3);
  move(10, 2, 'api', 3);
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  const dialog = workbench.root.querySelector('.rb-home-popup-backdrop').children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.equal(descendants(dialog).find(element => element.className === 'rb-home-recent-title').textContent,
    'Recent Locations (2)', 'the repeated jump target replaces its earlier entry');
  const rows = descendants(dialog).filter(element => element.className ===
    'rb-project-recent-row rb-project-recent-location');
  assert.equal(rows.length, 2);
});

test('Java project Recent popups remain empty for absent history and failed file reads', async () => {
  const uri = path => ({ scheme: 'file', path, fsPath: path, toString: () => `file://${path}` });
  const app = uri('/project/src/App.java'), greeter = uri('/project/src/Greeter.java');
  const listeners = new Set();
  const settings = {
    workspaceFolders: [{ uri: uri('/project') }], activeEditor: { resource: app },
    activeTextEditorControl: { getModel: () => ({ uri: app }), getPosition: () => ({ lineNumber: 1, column: 1 }) },
    onDidActiveEditorChange(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; },
    editorHistory: { getHistory() { throw Error('unavailable'); } },
    isInsideWorkspace: resource => resource.path.startsWith('/project/'),
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async exists() { throw Error('offline'); },
      async readFile() { throw Error('offline'); } },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const popup = () => workbench.root.querySelector('.rb-home-popup-backdrop');
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  const files = workbench.root.children.find(child => child.className === 'rb-switcher rb-recent-files show-file-icons');
  assert.ok(descendants(files).some(element => element.textContent === 'No recent files'));
  workbench.windowListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  settings.activeEditor = { resource: greeter };
  settings.activeTextEditorControl = { getModel: () => ({ uri: greeter }),
    getPosition: () => ({ lineNumber: 1, column: 1 }) };
  for (const listener of listeners) listener();
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  assert.equal(descendants(popup()).find(element => element.className === 'rb-home-recent-empty').textContent,
    'No matching items found.');
});

test('Java Home Quick Switch uses centered successor lists and applies bundled theme, view mode, and zoom', async () => {
  const values = new Map([['workbench.colorTheme', 'Dark 2026'], ['window.zoomLevel', 0]]);
  const writes = [];
  const configurationService = {
    getValue: key => values.get(key), keys: () => ({ default: [] }), inspect: () => ({}),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const home = createWorkbench('intellij', false, 0, [], { configurationService });
  const popup = () => home.root.querySelector('.rb-home-popup-backdrop');
  const rows = () => popup().children[0].children.filter(element => element.tag === 'button');
  const key = value => popup().listeners.get('keydown')({ key: value, preventDefault() {}, stopPropagation() {} });
  const open = () => home.commands.executeCommand('rocketbrain.desktop.quickSwitchScheme');

  await open(); key('1');
  assert.equal(popup().children[0].attributes.get('aria-label'), 'Quick Switch Theme');
  assert.deepEqual(rows().map(row => row.textContent), [
    '1  Islands Dark', '2  Islands Light', '3  Islands Darcula', '4  High Contrast',
    '5  Dark', '6  Light', '7  Light with Light Header', '8  Darcula', '9  Get More Themes…',
  ]);
  assert.deepEqual(rows().map(row => row.disabled), [true, true, true, false, false, false, true, true, true]);
  assert.equal(rows()[4].attributes.get('aria-current'), 'true');
  assert.equal(home.activeElement, rows()[4]);
  key('ArrowUp'); assert.equal(home.activeElement, rows()[3]);
  key('Enter'); await flush();
  assert.equal(values.get('workbench.colorTheme'), 'Default High Contrast');
  assert.equal(popup(), undefined);

  await open(); key('5');
  assert.equal(popup().children[0].attributes.get('aria-label'), 'Quick Switch View Mode');
  assert.deepEqual(rows().map(row => row.textContent), [
    '1  Start Presentation Mode', '2  Start Distraction Free Mode', '3  Start Full Screen',
    '4  Start Zen Mode', '5  Compact Mode', '6  Presentation Assistant',
  ]);
  assert.equal(rows()[5].disabled, true);
  key('5'); await flush();
  assert.equal(home.root.classList.contains('rb-compact-mode'), true);
  assert.equal(popup(), undefined);

  await open(); key('7');
  assert.equal(popup().children[0].attributes.get('aria-label'), 'Quick Switch Zoom');
  assert.deepEqual(rows().map(row => row.textContent),
    ['1  70%', '2  80%', '3  90%', '4  100%', '5  110%', '6  125%',
      '7  150%', '8  175%', '9  200%']);
  assert.equal(rows()[3].attributes.get('aria-current'), 'true');
  key('5'); await flush();
  assert.ok(Math.abs(values.get('window.zoomLevel') - Math.log(1.1) / Math.log(1.2)) < 1e-10);
  assert.equal(popup(), undefined);
  await open(); key('7');
  assert.equal(rows()[4].attributes.get('aria-current'), 'true');
  key('Escape'); assert.equal(popup(), undefined);
  assert.equal(writes.length, 2);
});

test('Home File entries use their own Main Menu customization without changing the project File menu', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 0, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const visibleIds = () => workbench.menuRegistry.getMenuItems('file')
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }))
    .map(item => item.command?.id);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  assert.ok(actionTree(dialog).open('Main Menu', 'File', 'Plugins…'),
    'a window without a project lists its Home File menu as File under Main Menu');
  actionTree(dialog).pick('Main Menu', 'File', 'Plugins…'); button('Remove').click();
  assert.ok(visibleIds().includes('rocketbrain.desktop.pluginsDialog'), 'Cancel/Apply owns the draft');
  button('Apply').click(); await flush();
  assert.equal(visibleIds().includes('rocketbrain.desktop.pluginsDialog'), false);
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  assert.ok(saved.RocketbrainHomeFileMenu.hidden.includes('home:command:rocketbrain.desktop.pluginsDialog'));
  workbench.updateContext('workspaceFolderCount', 1);
  assert.ok(visibleIds().includes('rocketbrain.desktop.pluginsDialog'),
    'a Home customization does not alter the project File menu');

  workbench = createWorkbench('intellij', false, 0, [], { profileStorage });
  assert.equal(visibleIds().includes('rocketbrain.desktop.pluginsDialog'), false,
    'the Home-specific customization persists in a new window');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'File', 'Exit'); button('Move Up').click(); button('Apply').click(); await flush();
  const labels = workbench.menuRegistry.getMenuItems('file')
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }))
    .map(item => item.submenu ? item.title : item.command?.title);
  assert.ok(labels.indexOf('Exit') < labels.indexOf('Power Save Mode') &&
    labels.indexOf('Exit') > labels.indexOf('New Projects Setup'),
    'the saved Home File order changes the menu that opens from the hamburger');
});

test('Home File Recent Projects opens a bounded submenu and keeps recent repair cancellation intact', async () => {
  const uri = name => ({ scheme: 'file', fsPath: `C:\\Projects\\${name}`, path: `/C:/Projects/${name}`,
    toString: () => `file:///C:/Projects/${name}` });
  const entries = Array.from({ length: 18 }, (_, index) => ({ folderUri: uri(`Project${index}`),
    label: `Project${index}` }));
  const history = [], openCalls = [];
  let recentChange;
  const workspacesService = {
    onDidChangeRecentlyOpened: callback => { recentChange = callback; return { dispose() {} }; },
    getRecentlyOpened: async () => ({ workspaces: entries, files: [] }),
    async addRecentlyOpened(items) { history.push(['add', items]); },
    async removeRecentlyOpened(items) { history.push(['remove', items]); },
  };
  const workbench = createWorkbench('intellij', false, 0, [], { workspacesService,
    externalCommands: { 'rocketbrain.java.openProject': argument => {
      openCalls.push(argument);
      return argument.origin === 'recent' ? { status: 'missing' } : { status: 'cancelled' };
    } } });
  await flush(); await flush();
  const visibleFile = () => workbench.menuRegistry.getMenuItems('file')
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const recent = visibleFile().find(item => item.title === 'Recent Projects');
  assert.equal(recent.submenu.id, 'RocketbrainHomeRecentMenu', 'the Home route has a submenu arrow');
  const rows = () => workbench.menuRegistry.getMenuItems(recent.submenu);
  const projectRows = rows().filter(item => item.group === '01_recent');
  assert.equal(projectRows.length, 16, 'the submenu has a bounded first page');
  assert.equal(projectRows[0].command.title, 'Project0');
  assert.equal(projectRows.at(-1).command.title, 'Project15');
  const browse = rows().find(item => item.command?.title === 'Browse All Recent Projects…');
  assert.equal(browse.command.id, 'rocketbrain.desktop.browseAllRecentProjects',
    'the Home submenu avoids Code OSS recent-path injection');
  await workbench.commands.executeCommand(browse.command.id);
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'workbench.action.openRecent'), 'the existing picker reaches later projects');
  assert.ok(projectRows.every(item => !item.command.id.includes('Projects') &&
    !item.command.id.includes('Project0')), 'registered action IDs contain no project path or title');

  await workbench.commands.executeCommand(projectRows[0].command.id);
  assert.equal(openCalls.length, 2, 'the existing missing-project review is reused');
  assert.equal(openCalls[0].uri.fsPath, entries[0].folderUri.fsPath);
  assert.equal(openCalls[1].repairMissingRecent, true);
  assert.deepEqual(history, [], 'cancelling repair does not rewrite the recent list');

  entries.splice(0, entries.length, { folderUri: uri('Replacement'), label: 'Replacement' });
  recentChange(); await flush(); await flush();
  assert.deepEqual(rows().filter(item => item.group === '01_recent').map(item => item.command.title),
    ['Replacement']);
  assert.equal(rows().some(item => item.command?.title === 'Project0'), false);
  workbench.updateContext('workspaceFolderCount', 1);
  assert.equal(visibleFile().some(item => item.submenu?.id === 'RocketbrainHomeRecentMenu'), false,
    'project File uses its original menu instead of the Home recent list');
  const database = createWorkbench('datagrip', false, 0);
  assert.equal(database.menuRegistry.getMenuItems('file').some(item =>
    item.submenu?.id === 'RocketbrainHomeRecentMenu' &&
    (!item.when || item.when.evaluate({ getValue: key => database.contextValue(key) }))), false);
});

test('Editor Appearance and Editor Tabs keep the original hierarchy and persist supported controls', async () => {
  const defaults = new Map([
    ['editor.fontSize', 14], ['editor.tabSize', 4],
    ['editor.lineNumbers', 'on'], ['editor.guides.indentation', true], ['editor.selectionHighlight', true],
    ['workbench.editor.wrapTabs', false], ['workbench.editor.tabSizing', 'fit'],
    ['workbench.editor.pinnedTabsOnSeparateRow', false], ['workbench.editor.showIcons', true],
    ['workbench.editor.enablePreview', true],
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-appearance' });
  assert.ok(find(element => element.attributes.get('aria-label') === 'Editor > General > Appearance'));
  assert.equal(button('Editor Tabs').attributes.get('aria-label'), 'Editor > General > Editor Tabs');
  assert.equal(button('Code Style').attributes.get('aria-label'), 'Editor > Code Style');
  assert.equal(field('Line numbering').value, 'on');
  field('Line numbering').value = 'relative'; field('Line numbering').listeners.get('change')();
  field('Show indent guides').checked = false; field('Show indent guides').listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-appearance' });
  field('Line numbering').value = 'relative'; field('Line numbering').listeners.get('change')();
  field('Highlight occurrences of selected text').checked = false;
  field('Highlight occurrences of selected text').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.slice(0, 2), [
    ['editor.lineNumbers', 'relative', 2], ['editor.selectionHighlight', false, 2],
  ]);
  button('Editor Tabs').click();
  assert.equal(field('Show tabs in').value, 'false');
  field('Show tabs in').value = 'true'; field('Show tabs in').listeners.get('change')();
  field('When one row does not fit').value = 'shrink'; field('When one row does not fit').listeners.get('change')();
  field('Show pinned tabs in a separate row').checked = true;
  field('Show pinned tabs in a separate row').listeners.get('change')();
  field('Enable preview tab').checked = false; field('Enable preview tab').listeners.get('change')();
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(writes.slice(2), [
    ['workbench.editor.wrapTabs', true, 2], ['workbench.editor.tabSizing', 'shrink', 2],
    ['workbench.editor.pinnedTabsOnSeparateRow', true, 2], ['workbench.editor.enablePreview', false, 2],
  ]);

  const restored = createWorkbench('intellij', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  const restoredDialog = restored.root.querySelector('.rb-settings-backdrop')?.children[0];
  const restoredFields = descendants(restoredDialog);
  assert.equal(restoredFields.find(element => element.attributes.get('aria-label') === 'Show tabs in').value, 'true');
  assert.equal(restoredFields.find(element => element.attributes.get('aria-label') === 'Enable preview tab').checked, false);
});

test('Window and tab context menus reopen Editor Tabs after the tab strip is hidden', async () => {
  const placementKey = 'rocketbrain.workbench.editorTabPlacement';
  const defaults = new Map([['workbench.editor.showTabs', 'multiple'], [placementKey, 'top']]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const menu = id => workbench.menus.find(row => (row.id?.id ?? row.id) === id &&
    row.item.command?.id === 'rocketbrain.desktop.configureEditorTabs');
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.submenu?.id === 'RocketbrainEditorTabsMenu' && row.item.title === 'Editor Tabs'));
  assert.ok(menu('RocketbrainEditorTabsMenu'));
  assert.ok(menu('editor-title-context'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const control = host => descendants(dialog(host)).find(element => element.attributes.get('aria-label') === 'Tab placement');
  const button = (host, label) => descendants(dialog(host)).find(element => element.tag === 'button' && element.textContent === label);

  await workbench.commands.executeCommand(menu('RocketbrainEditorTabsMenu').item.command.id);
  assert.equal(control(workbench).value, 'top');
  control(workbench).value = 'none'; control(workbench).listeners.get('change')();
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand(menu('editor-title-context').item.command.id);
  control(workbench).value = 'none'; control(workbench).listeners.get('change')();
  button(workbench, 'OK').click(); await flush();
  assert.deepEqual(writes, [['workbench.editor.showTabs', 'none', 2], [placementKey, 'none', 2]]);
  assert.equal(dialog(workbench), undefined);

  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  assert.equal(control(restored).value, 'none');
  control(restored).value = 'bottom'; control(restored).listeners.get('change')();
  button(restored, 'OK').click(); await flush();
  assert.deepEqual(writes.slice(2), [[placementKey, 'bottom', 2], ['workbench.editor.showTabs', 'multiple', 2]]);
  const bottom = createWorkbench('datagrip', false, 1, [], { configurationService });
  await bottom.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  assert.equal(control(bottom).value, 'bottom');
});

test('IntelliJ Window menu cycles only open project windows in both directions', async () => {
  const focused = [], queries = [];
  const nativeHostService = { windowId: 5,
    async getWindows(options) {
      queries.push(options);
      return [
        { id: 2, title: 'Billing', workspace: { id: 'billing' } },
        { id: 4, title: 'DataGrip', workspace: { id: 'database' } },
        { id: 5, title: 'Orders', workspace: { id: 'orders' } },
        { id: 9, title: 'Inventory', workspace: { id: 'inventory' } },
        { id: 10, title: 'Welcome' },
      ];
    },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java'], [4, 'database'], [9, 'java']])) });
  const menu = workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '4_project_windows').map(row => row.item.command.title);
  assert.deepEqual(menu, ['Next Project Window', 'Previous Project Window']);
  const bindings = require('../package.json').contributes.keybindings;
  assert.deepEqual(bindings.filter(row => ['rocketbrain.desktop.nextProjectWindow',
    'rocketbrain.desktop.previousProjectWindow'].includes(row.command)).map(row => [row.key, row.when]), [
    ['ctrl+alt+]', '!inQuickOpen'],
    ['ctrl+alt+[', '!inQuickOpen'],
  ]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.previousProjectWindow'), true);
  nativeHostService.windowId = 9;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), true);
  assert.deepEqual(focused, [9, 2, 2]);
  assert.ok(queries.every(options => options.includeAuxiliaryWindows === false));
});

test('IntelliJ Window chooser focuses a selected project and leaves cancel or the current window alone', async () => {
  const focused = [];
  const nativeHostService = { windowId: 3,
    async getWindows() { return [
      { id: 3, title: 'Orders', workspace: { id: 'orders' } },
      { id: 7, title: 'Welcome' },
      { id: 8, title: 'Billing', filename: 'C:\\Projects\\Billing', workspace: { id: 'billing' } },
    ]; },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const settings = { nativeHostService, pick: 'Billing',
    BroadcastChannel: projectModeChannel(new Map([[8, 'java']])) };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), true);
  assert.deepEqual(focused, [8]);
  assert.deepEqual(workbench.events.find(event => event[0] === 'pick'),
    ['pick', 'Switch to project window', ['Orders', 'Billing']]);
  settings.pick = 'Orders';
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  settings.pick = 'Cancel';
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  assert.deepEqual(focused, [8]);
  const database = createWorkbench('datagrip', false, 1, [], { nativeHostService });
  assert.equal(await database.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), false);
  assert.deepEqual(focused, [8]);
});

test('IntelliJ Window switching excludes unknown and stale project modes', async () => {
  const focused = [];
  const nativeHostService = { windowId: 1,
    async getWindows() { return [
      { id: 1, title: 'Current', workspace: { id: 'current' } },
      { id: 2, title: 'Database', workspace: { id: 'database' } },
      { id: 3, title: 'Unknown', workspace: { id: 'unknown' } },
      { id: 4, title: 'Stale', workspace: { id: 'stale' } },
    ]; },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const BaseChannel = projectModeChannel(new Map([[2, 'database']]));
  class StaleChannel extends BaseChannel {
    postMessage(message) {
      super.postMessage(message);
      if (message.kind === 'request' && message.targetWindowId === 4) {
        queueMicrotask(() => this.onmessage?.({ data: { kind: 'response',
          nonce: 'previous-request', windowId: 4, mode: 'java' } }));
      }
    }
  }
  const settings = { nativeHostService, BroadcastChannel: StaleChannel, pick: 'Unknown' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  assert.deepEqual(workbench.events.find(event => event[0] === 'pick'),
    ['pick', 'Switch to project window', ['Current']]);
  assert.deepEqual(focused, []);
});

test('IntelliJ Window chooser rechecks project mode before focusing a selected window', async () => {
  const focused = [], modes = new Map([[8, 'java']]);
  let requests = 0;
  const nativeHostService = { windowId: 3,
    async getWindows() { return [
      { id: 3, title: 'Current', workspace: { id: 'current' } },
      { id: 8, title: 'Billing', workspace: { id: 'billing' } },
    ]; },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const BroadcastChannel = projectModeChannel(modes, id => {
    if (id === 8 && ++requests === 2) modes.set(8, 'database');
  });
  const workbench = createWorkbench('intellij', false, 1, [],
    { nativeHostService, BroadcastChannel, pick: 'Billing' });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  assert.equal(requests, 2);
  assert.deepEqual(focused, []);
});

test('IntelliJ Window menu shows live Java projects directly and rechecks each selected entry', async () => {
  const focused = [], modes = new Map([[2, 'java'], [4, 'database']]);
  const nativeHostService = { windowId: 5,
    async getWindows() { return [
      { id: 2, title: 'Billing', workspace: { id: 'billing' } },
      { id: 4, title: 'DataGrip', workspace: { id: 'database' } },
      { id: 5, title: 'Orders', workspace: { id: 'orders' } },
      { id: 9, title: 'No response', workspace: { id: 'unknown' } },
    ]; },
    async focusWindow({ targetWindowId }) { focused.push(targetWindowId); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(modes) });
  await new Promise(resolve => setTimeout(resolve, 330));
  const entries = () => workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command);
  assert.deepEqual(entries().map(row => row.title), ['Billing', 'Orders']);
  assert.deepEqual(entries().map(row => row.toggled?.value), [2, 5]);
  assert.equal(workbench.contextValue('rocketbrain.currentWindowId'), 5);
  assert.equal(await workbench.commands.executeCommand(entries()[1].id), false);
  assert.equal(await workbench.commands.executeCommand(entries()[0].id), true);
  assert.deepEqual(focused, [2]);
  modes.set(2, 'database');
  assert.equal(await workbench.commands.executeCommand(entries()[0].id), false);
  assert.deepEqual(focused, [2]);
});

test('IntelliJ Window menu omits a project that closes while its mode is queried', async () => {
  let windows = [
    { id: 1, title: 'Current', workspace: { id: 'current' } },
    { id: 8, title: 'Closing', workspace: { id: 'closing' } },
  ];
  const BroadcastChannel = projectModeChannel(new Map([[8, 'java']]), id => {
    if (id === 8) windows = windows.filter(window => window.id !== 8);
  });
  const workbench = createWorkbench('intellij', false, 1, [], {
    nativeHostService: { windowId: 1, async getWindows() { return windows; } }, BroadcastChannel,
  });
  await flush();
  assert.deepEqual(workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command.title), ['Current']);
});

test('IntelliJ Window project entries refresh on open, focus, mode change, and menu opening', async () => {
  const modes = new Map([[2, 'java']]), listeners = {};
  let windows = [
    { id: 1, title: 'Current', workspace: { id: 'current' } },
    { id: 2, title: 'Billing', workspace: { id: 'billing' } },
  ];
  let channel;
  const BaseChannel = projectModeChannel(modes);
  class SignalChannel extends BaseChannel {
    constructor(name) { super(name); channel = this; }
    close() { this.closed = true; }
  }
  const nativeHostService = { windowId: 1, async getWindows() { return windows; },
    onDidOpenMainWindow(listener) { listeners.open = listener; return { dispose() { delete listeners.open; } }; },
    onDidFocusMainWindow(listener) { listeners.focus = listener; return { dispose() { delete listeners.focus; } }; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: SignalChannel });
  const entries = () => workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command.title);
  await flush();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  modes.set(2, 'database');
  channel.onmessage({ data: { kind: 'changed', windowId: 2 } });
  await flush();
  assert.deepEqual(entries(), ['Current']);
  modes.set(2, 'java');
  listeners.focus();
  await flush();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  windows = windows.filter(window => window.id !== 2);
  listeners.focus();
  await flush();
  assert.deepEqual(entries(), ['Current']);
  windows.push({ id: 7, title: 'Inventory', workspace: { id: 'inventory' } });
  modes.set(7, 'java');
  listeners.open();
  await flush();
  assert.deepEqual(entries(), ['Current', 'Inventory']);
  windows.push({ id: 8, title: 'Reports', workspace: { id: 'reports' } });
  modes.set(8, 'java');
  await new Promise(resolve => setTimeout(resolve, 260));
  workbench.openMenu('RocketbrainWindowMenu');
  assert.deepEqual(entries(), ['Current', 'Inventory']);
  await flush();
  assert.deepEqual(entries(), ['Current', 'Inventory', 'Reports']);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.deepEqual(entries(), []);
  await flush();
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  await flush();
  assert.deepEqual(entries(), ['Current', 'Inventory', 'Reports']);
  workbench.dispose();
  assert.deepEqual(entries(), []);
  assert.equal(channel.closed, true);
  assert.equal(listeners.open, undefined);
  assert.equal(listeners.focus, undefined);
});

test('IntelliJ Window direct entries clear immediately when mode changes during refresh', async () => {
  let windows = [
    { id: 1, title: 'Current', workspace: { id: 'current' } },
    { id: 2, title: 'Billing', workspace: { id: 'billing' } },
  ];
  let onOpen;
  const nativeHostService = { windowId: 1, async getWindows() { return windows; },
    onDidOpenMainWindow(listener) { onOpen = listener; return { dispose() {} }; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java']])) });
  const entries = () => workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command.title);
  await flush();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  windows = [...windows, { id: 9, title: 'Unknown', workspace: { id: 'unknown' } }];
  onOpen();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.deepEqual(entries(), []);
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.deepEqual(entries(), []);
});

function projectModeChannel(modes, onRequest = () => {}) {
  return class ProjectModeChannel {
    constructor(name) { assert.equal(name, 'rocketbrain.project-window-mode.v1'); }
    postMessage(message) {
      if (message.kind !== 'request') return;
      onRequest(message.targetWindowId);
      const mode = modes.get(message.targetWindowId);
      if (mode) queueMicrotask(() => this.onmessage?.({ data: {
        kind: 'response', nonce: message.nonce, windowId: message.targetWindowId, mode,
      } }));
    }
    close() {}
  };
}

test('IntelliJ File menu closes the current, other, and all project windows through their distinct routes', async () => {
  const operations = [];
  let windows = [
    { id: 2, title: 'Billing', workspace: { id: 'billing' } },
    { id: 4, title: 'Welcome' },
    { id: 5, title: 'Orders', workspace: { id: 'orders' } },
    { id: 9, title: 'Inventory', workspace: { id: 'inventory' } },
  ];
  const nativeHostService = { windowId: 5,
    async getWindows(options) {
      assert.equal(options.includeAuxiliaryWindows, false);
      return windows;
    },
    async closeWindow({ targetWindowId }) {
      operations.push(['close-window', targetWindowId]);
      windows = windows.filter(window => window.id !== targetWindowId);
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java'], [9, 'java']])),
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current']) } });
  const closeItems = workbench.menus.filter(row => row.id === 'file' && row.item.group === '6_close');
  assert.deepEqual(closeItems.map(row => row.item.command.title),
    ['Close Project', 'Connect to Remote…', 'Close All Projects', 'Close Other Projects']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeProject'), true);
  assert.deepEqual(operations, [['close-current']]);
  operations.length = 0;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeOtherProjects'), true);
  assert.deepEqual(operations, [['close-window', 2], ['close-window', 9]]);
  assert.deepEqual(windows.map(window => window.id), [4, 5]);
  operations.length = 0;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), true);
  assert.deepEqual(operations, [['close-current']]);
  const database = createWorkbench('datagrip', false, 1, [], { nativeHostService,
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current-database']) } });
  assert.equal(await database.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), false);
  assert.equal(await database.commands.executeCommand('rocketbrain.desktop.closeProject'), true);
  assert.deepEqual(operations, [['close-current'], ['close-current-database']]);
  assert.deepEqual(windows.map(window => window.id), [4, 5]);
});

test('Close All Projects stops after an unsaved project vetoes its close', async () => {
  const operations = [];
  const nativeHostService = { windowId: 5,
    async getWindows() { return [
      { id: 2, title: 'Billing', workspace: { id: 'billing' }, dirty: true },
      { id: 5, title: 'Orders', workspace: { id: 'orders' } },
      { id: 9, title: 'Inventory', workspace: { id: 'inventory' } },
    ]; },
    async closeWindow({ targetWindowId }) { operations.push(['close-window', targetWindowId]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java'], [9, 'java']])),
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current']) } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), false);
  assert.deepEqual(operations, [['close-window', 2]]);
});

test('Close All Projects excludes DataGrip, unknown, and already closed windows', async () => {
  const operations = [];
  let windows = [
    { id: 2, workspace: { id: 'java' } },
    { id: 5, workspace: { id: 'current' } },
    { id: 7, workspace: { id: 'database' } },
    { id: 9, workspace: { id: 'unknown' } },
    { id: 12, workspace: { id: 'just-closed' } },
  ];
  const nativeHostService = { windowId: 5,
    async getWindows() { return windows; },
    async closeWindow({ targetWindowId }) {
      operations.push(['close-window', targetWindowId]);
      windows = windows.filter(window => window.id !== targetWindowId);
    },
  };
  const BroadcastChannel = projectModeChannel(new Map([[2, 'java'], [7, 'database'], [12, 'java']]), id => {
    if (id === 12) windows = windows.filter(window => window.id !== 12);
  });
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService, BroadcastChannel,
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current']) } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), false);
  assert.deepEqual(operations, [['close-window', 2]]);
  assert.deepEqual(windows.map(window => window.id), [5, 7, 9]);
  assert.equal(workbench.events.some(event => event[0] === 'warn' &&
    event[1] === 'Some project windows could not be verified and were left open.'), true);
});

test('Editor Tabs restores the prior placement when native tab visibility rejects Apply', async () => {
  const placementKey = 'rocketbrain.workbench.editorTabPlacement';
  const defaults = new Map([['workbench.editor.showTabs', 'multiple'], [placementKey, 'top']]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      if (key === 'workbench.editor.showTabs') throw new Error('native setting unavailable');
      if (value === undefined) user.delete(key); else user.set(key, value);
    },
  };
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await host.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  const dialog = host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const placement = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Tab placement');
  placement.value = 'bottom'; placement.listeners.get('change')();
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[placementKey, 'bottom', 2], ['workbench.editor.showTabs', 'multiple', 2], [placementKey, undefined, 2]]);
  assert.equal(user.has(placementKey), false);
  assert.ok(host.root.querySelector('.rb-settings-backdrop'));
});

test('Editor Tabs stages left and right placement with side width and restores saved choices', async () => {
  const placementKey = 'rocketbrain.workbench.editorTabPlacement';
  const widthKey = 'rocketbrain.workbench.editorSideTabWidth';
  const defaults = new Map([['workbench.editor.showTabs', 'multiple'], [placementKey, 'top'], [widthKey, 220]]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = (host, label) => descendants(dialog(host)).find(element => element.attributes.get('aria-label') === label);
  const button = (host, label) => descendants(dialog(host)).find(element => element.tag === 'button' && element.textContent === label);
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  await host.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  field(host, 'Tab placement').value = 'left'; field(host, 'Tab placement').listeners.get('change')();
  field(host, 'Side tab width').value = '300'; field(host, 'Side tab width').listeners.get('input')();
  button(host, 'Cancel').click();
  assert.deepEqual(writes, []);
  await host.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  field(host, 'Tab placement').value = 'right'; field(host, 'Tab placement').listeners.get('change')();
  field(host, 'Side tab width').value = '300'; field(host, 'Side tab width').listeners.get('input')();
  button(host, 'OK').click(); await flush();
  assert.deepEqual(writes, [[placementKey, 'right', 2], ['workbench.editor.showTabs', 'multiple', 2], [widthKey, 300, 2]]);
  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  assert.equal(field(restored, 'Tab placement').value, 'right');
  assert.equal(field(restored, 'Side tab width').value, '300');
});

test('Editor Tabs close selection stages Cancel, applies to the core setting and restores', async () => {
  const key = 'rocketbrain.workbench.editorTabCloseSelection';
  const defaults = new Map([[key, 'native']]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: name => ({ defaultValue: defaults.get(name), userValue: user.get(name) }),
    getValue: name => name === 'workbench.editor.focusRecentEditorAfterClose' ? false : undefined,
    async updateValue(name, value, target) { writes.push([name, value, target]); user.set(name, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = host => descendants(dialog(host)).find(element =>
    element.attributes.get('aria-label') === 'When the current tab is closed, activate');
  const button = (host, label) => descendants(dialog(host)).find(element =>
    element.tag === 'button' && element.textContent === label);
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field(host).value, 'right');
  field(host).value = 'left'; field(host).listeners.get('change')();
  button(host, 'Cancel').click();
  assert.deepEqual(writes, []);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  field(host).value = 'recent'; field(host).listeners.get('change')();
  button(host, 'Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'recent', 2]]);
  assert.equal(field(host).value, 'recent');
  button(host, 'OK').click(); await flush();
  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field(restored).value, 'recent');
});

test('Editor Tabs limit stages a per-group core limit and keeps the unavailable policy disabled', async () => {
  const defaults = new Map([
    ['workbench.editor.limit.value', 10], ['workbench.editor.limit.enabled', true],
    ['workbench.editor.limit.perEditorGroup', true], ['workbench.editor.limit.excludeDirty', false],
    ['workbench.editor.showTabs', 'multiple'], ['rocketbrain.workbench.editorTabPlacement', 'top'],
    ['rocketbrain.workbench.editorTabLimitPolicy', 'close-unchanged'],
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    getValue: key => user.get(key) ?? defaults.get(key),
    async updateValue(key, value, target) { writes.push([key, value, target]);
      if (value === undefined) user.delete(key); else user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const dialog = () => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field('Tab limit').value, '10');
  assert.equal(field('When tabs exceed the limit').value, 'close-unchanged');
  assert.equal(field('When tabs exceed the limit').children[1].disabled, true);
  field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  field('Tab limit').value = '2.5'; field('Tab limit').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, []);
  field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [
    ['workbench.editor.limit.enabled', false, 2],
    ['workbench.editor.limit.perEditorGroup', true, 2],
    ['workbench.editor.limit.excludeDirty', false, 2],
    ['workbench.editor.limit.value', 3, 2],
    ['workbench.editor.showTabs', 'multiple', 2],
    ['workbench.editor.limit.enabled', true, 2],
  ]);
	field('Tab limit').value = '1'; field('Tab limit').listeners.get('input')();
	button('Apply').click(); await flush();
	assert.equal(user.get('workbench.editor.showTabs'), 'none');
	assert.equal(field('Tab placement').value, 'top');
	field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
	button('Apply').click(); await flush();
	assert.equal(user.get('workbench.editor.showTabs'), 'multiple');
  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  const restoredField = descendants(restored.root.querySelector('.rb-settings-backdrop')?.children[0])
    .find(element => element.attributes.get('aria-label') === 'Tab limit');
  assert.equal(restoredField.value, '3');
});

test('failed tab limit write restores the earlier core settings without enforcing an interim limit', async () => {
  const defaults = new Map([
    ['workbench.editor.limit.value', 10], ['workbench.editor.limit.enabled', true],
    ['workbench.editor.limit.perEditorGroup', true], ['workbench.editor.limit.excludeDirty', false],
  ]);
  const user = new Map(), writes = [];
  let failEnable = true;
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    getValue: key => user.get(key) ?? defaults.get(key),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      if (key === 'workbench.editor.limit.enabled' && value === true && failEnable) {
        failEnable = false; throw new Error('blocked');
      }
      if (value === undefined) user.delete(key); else user.set(key, value);
    },
  };
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Tab limit');
  const apply = () => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === 'Apply');
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  field().value = '3'; field().listeners.get('input')();
  apply().click(); await flush();
  assert.equal(user.size, 0);
  assert.ok(writes.some(([key, value]) => key === 'workbench.editor.limit.value' && value === 3));
  assert.equal(writes.at(-1)[0], 'workbench.editor.limit.enabled');
  assert.equal(writes.at(-1)[1], undefined);
  assert.ok(dialog());
});

test('Editor Tabs limit writes the application setting and reports a current project override', async () => {
  const defaults = new Map([
    ['workbench.editor.limit.value', 10], ['workbench.editor.limit.enabled', true],
    ['workbench.editor.limit.perEditorGroup', true], ['workbench.editor.limit.excludeDirty', false],
    ['workbench.editor.showTabs', 'multiple'], ['rocketbrain.workbench.editorTabPlacement', 'top'],
  ]);
  const user = new Map(), workspace = new Map([['workbench.editor.limit.value', 2]]), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key), workspaceValue: workspace.get(key) }),
    getValue: key => workspace.get(key) ?? user.get(key) ?? defaults.get(key),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      const values = target === 5 ? workspace : user;
      if (value === undefined) values.delete(key); else values.set(key, value);
    },
  };
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field('Tab limit').value, '10');
  assert.equal(field('Settings scope'), undefined);
  const tabLimit = descendants(dialog()).find(element => element.className?.split(' ').includes('rb-settings-field') &&
    element.children.includes(field('Tab limit')));
  assert.match(tabLimit.children.find(child => child.className === 'rb-settings-field-description').textContent,
    /Current project overrides this setting./);
  field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(user.get('workbench.editor.limit.value'), 3);
  assert.equal(workspace.get('workbench.editor.limit.value'), 2, 'the project file is left as it is');
  assert.ok(writes.every(([, , target]) => target === 2));
});

test('DataGrip Smart Keys stages host editor behavior and applies only selected application settings', async () => {
  const defaults = new Map([
    ['editor.autoClosingBrackets', 'languageDefined'],
    ['editor.autoClosingQuotes', 'languageDefined'],
    ['editor.autoSurround', 'languageDefined'],
  ]);
  const user = new Map([['editor.autoClosingQuotes', 'always']]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = (host, predicate) => descendants(dialog(host)).find(predicate);
  const button = (host, label) => find(host, element => element.tag === 'button' && element.textContent === label);
  const field = (host, label) => find(host, element => element.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  assert.ok(find(workbench, element => element.attributes.get('aria-label') === 'Editor > General > Smart Keys'));
  assert.ok(find(workbench, element => element.textContent === 'Editor › General › Smart Keys'));
  assert.equal(field(workbench, 'Settings scope'), undefined, 'Smart Keys are application settings');
  assert.equal(field(workbench, 'Insert paired brackets (), [], {}, <>').checked, true);
  assert.equal(field(workbench, 'Insert pair quote').checked, true,
    'an existing always mode is preserved as an enabled option');
  assert.equal(field(workbench, 'Surround selection on typing quote or brace').checked, true);
  field(workbench, 'Insert paired brackets (), [], {}, <>').checked = false;
  field(workbench, 'Insert paired brackets (), [], {}, <>').listeners.get('change')();
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);
  assert.equal(user.has('editor.autoClosingBrackets'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  field(workbench, 'Insert paired brackets (), [], {}, <>').checked = false;
  field(workbench, 'Insert paired brackets (), [], {}, <>').listeners.get('change')();
  field(workbench, 'Surround selection on typing quote or brace').checked = false;
  field(workbench, 'Surround selection on typing quote or brace').listeners.get('change')();
  button(workbench, 'Apply').click(); await flush();
  assert.deepEqual(writes, [
    ['editor.autoClosingBrackets', 'never', 2],
    ['editor.autoSurround', 'never', 2],
  ]);
  assert.equal(user.get('editor.autoClosingQuotes'), 'always',
    'applying another Smart Key must not reset a pre-existing editor strategy');
  assert.equal(field(workbench, 'Insert paired brackets (), [], {}, <>').checked, false);
  button(workbench, 'OK').click(); await flush();

  const reopened = createWorkbench('datagrip', false, 1, [], { configurationService });
  await reopened.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  assert.equal(field(reopened, 'Insert paired brackets (), [], {}, <>').checked, false);
  assert.equal(field(reopened, 'Surround selection on typing quote or brace').checked, false);
  field(reopened, 'Insert paired brackets (), [], {}, <>').checked = true;
  field(reopened, 'Insert paired brackets (), [], {}, <>').listeners.get('change')();
  button(reopened, 'OK').click(); await flush();
  assert.deepEqual(writes.at(-1), ['editor.autoClosingBrackets', 'languageDefined', 2]);

  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  // The tree opens with only the path to the selected row unfolded (orig-dg/settings-tree-reopen-todo-0241.png).
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  // IntelliJ IDEA has the page as well (orig-idea/settings-smart-keys-0230.png).
  assert.equal(button(java, 'Smart Keys')?.attributes.get('aria-label'), 'Editor > General > Smart Keys');
});

test('Code Folding stages the arrows and import folding until Apply, with the originals\' groups in both modes', async () => {
  // orig-idea/settings-code-folding-0252.json, orig-dg/settings-code-folding-0253.json, -off-0253.json: clearing the arrows box
  // disables Show bottom arrows and leaves the list usable. Imports is checked as in the originals (a workbench default).
  const defaults = new Map([
    ['editor.showFoldingControls', 'mouseover'],
    ['editor.foldingImportsByDefault', true],
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = (host, predicate) => descendants(dialog(host)).find(predicate);
  const button = (host, label) => find(host, element => element.tag === 'button' && element.textContent === label);
  const field = (host, label) => find(host, element => element.attributes.get('aria-label') === label);
  const headings = host => descendants(dialog(host)).filter(element => element.className.includes('rb-settings-section-heading'))
    .map(element => element.textContent);
  const change = (host, label, value) => {
    const control = field(host, label);
    if (typeof value === 'boolean') control.checked = value; else control.value = value;
    control.listeners.get('change')();
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(button(workbench, 'Code Folding').attributes.get('aria-label'), 'Editor > General > Code Folding');
  assert.ok(find(workbench, element => element.textContent === 'Editor › General › Code Folding'));
  assert.equal(field(workbench, 'Settings scope'), undefined);
  assert.deepEqual(headings(workbench), ['General', 'JSON', 'Markdown', 'SQL', 'XML', 'YAML']);
  assert.equal(field(workbench, 'Show code folding arrows').checked, true);
  assert.equal(field(workbench, 'Show code folding arrows mode').value, 'mouseover');
  assert.deepEqual(Array.from(field(workbench, 'Show code folding arrows mode').children, option => option.textContent),
    ['Always', 'On mouse hover']);
  assert.equal(field(workbench, 'Imports').checked, true);
  assert.equal(field(workbench, 'Imports').disabled, false);
  // Rows without Rocketbrain behavior keep the recorded marks and are disabled.
  for (const [label, checked] of [['Show bottom arrows', false], ['File header', true], ['Documentation comments', false],
    ['Show key count in folded JSON', true], ['Collapse table of contents', true],
    ['Put underscores inside numeric literals (6-digit or longer)', false], ['Data URIs', true],
    ['Limit folded keys and values to', true]]) {
    assert.equal(field(workbench, label).checked, checked, label);
    assert.equal(field(workbench, label).disabled, true, label);
  }
  assert.equal(field(workbench, 'Folded key and value length').value, '20');
  assert.equal(field(workbench, 'One-line methods'), undefined, 'DataGrip has no Java group');
  change(workbench, 'Show code folding arrows mode', 'always');
  change(workbench, 'Imports', false);
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  change(workbench, 'Show code folding arrows', false);
  assert.equal(field(workbench, 'Show code folding arrows mode').disabled, false);
  assert.equal(find(workbench, element => element.attributes.get('aria-label') === 'Show bottom arrows').disabled, true);
  // Changed back, nothing is left to apply.
  change(workbench, 'Show code folding arrows', true);
  assert.equal(button(workbench, 'Apply').disabled, true);
  change(workbench, 'Show code folding arrows', false);
  button(workbench, 'Apply').click(); await flush();
  assert.deepEqual(writes, [['editor.showFoldingControls', 'never', 2]]);
  assert.equal(field(workbench, 'Show code folding arrows').checked, false);
  // While the box is clear the list shows the value checking it gives.
  assert.equal(field(workbench, 'Show code folding arrows mode').value, 'mouseover');
  change(workbench, 'Show code folding arrows', true);
  change(workbench, 'Show code folding arrows mode', 'always');
  change(workbench, 'Imports', false);
  button(workbench, 'OK').click(); await flush();
  assert.deepEqual(writes.slice(1), [
    ['editor.showFoldingControls', 'always', 2],
    ['editor.foldingImportsByDefault', false, 2],
  ]);
  assert.equal(dialog(workbench), undefined);

  const reopened = createWorkbench('datagrip', false, 1, [], { configurationService });
  await reopened.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(field(reopened, 'Show code folding arrows').checked, true);
  assert.equal(field(reopened, 'Show code folding arrows mode').value, 'always');
  assert.equal(field(reopened, 'Imports').checked, false);
  button(reopened, 'Cancel').click();

  // IntelliJ IDEA has the page too, with its Java and JavaScript groups and without the SQL group.
  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(button(java, 'Code Folding')?.attributes.get('aria-label'), 'Editor > General > Code Folding');
  assert.deepEqual(headings(java), ['General', 'Java', 'JavaScript', 'JSON', 'Markdown', 'XML', 'YAML']);
  for (const [label, checked] of [['One-line methods', true], ['"Closures" (anonymous classes implementing one method, before Java 8)', true],
    ["Replace 'var' with inferred type", false], ['@SuppressWarnings', true], ['XML literals', false]]) {
    assert.equal(field(java, label).checked, checked, label);
    assert.equal(field(java, label).disabled, true, label);
  }
  assert.equal(field(java, 'Put underscores inside numeric literals (6-digit or longer)'), undefined);
});

test('File Properties is in the File menu with Associate with File Type', async () => {
  const workbench = createWorkbench('intellij');
  const file = workbench.menus.find(row => row.id === 'file' && row.item.title === 'File Properties');
  assert.ok(file, 'File Properties is a File menu submenu');
  const subId = typeof file.item.submenu === 'string' ? file.item.submenu : file.item.submenu?.id;
  assert.ok(workbench.menus.some(row => (typeof row.id === 'string' ? row.id : row.id?.id) === subId &&
    row.item.command?.id === 'rocketbrain.project.associateFileType'));
});

test('Keymap exposes active bindings and Menus stages real toolbar edits while Advanced lists its remaining limit', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Keymap: Windows')));
  assert.ok(find(element => element.attributes.get('aria-label') === 'Search actions and shortcuts'));
  assert.equal(button('Apply').disabled, true);
  // The group row opens a page with a link to each of its rows (orig-dg/settings-tree-group-appearance-0241.png).
  button('Appearance & Behavior').click();
  button('Menus and Toolbars').click();
  const tree = actionTree(dialog);
  assert.deepEqual(tree.level(1).slice(0, 3), ['Main Menu', 'Main Toolbar', 'Editor Popup Menu']);
  assert.equal(tree.selected(), 'Main Menu', 'the page opens with Main Menu selected as in the original');
  assert.ok(button('Add…'));
  assert.ok(tree.open('Main Menu', 'View'));
  assert.ok(tree.open('Main Toolbar', 'Right', 'Run Java'));
  button('Advanced Settings').click();
  assert.ok(find(element => element.attributes.get('aria-label') === 'Search advanced settings'));
  assert.equal(descendants(dialog()).some(element => element.className === 'rb-settings-note'), false);
  assert.ok(find(element => element.attributes.get('aria-label') ===
    "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab"));
  assert.equal(button('Apply').disabled, true);
});

test('Advanced Settings editor tab double click stages, applies, restores, and avoids tab actions', async () => {
  const key = 'rocketbrain.workbench.hideToolWindowsOnEditorTabDoubleClick.v1';
  const label = "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab";
  // On by default, as in the originals; this window starts with the row turned off.
  const fresh = createWorkbench('intellij', false, 1, [[0, 'workbench.view.extension.rocketbrain']]);
  await flush();
  const freshTab = (() => {
    const document = fresh.root.ownerDocument;
    const part = document.createElement('div'); part.className = 'part editor';
    const group = document.createElement('div'); group.className = 'editor-group-container';
    const title = document.createElement('div'); title.className = 'title';
    const tabs = document.createElement('div'); tabs.className = 'tabs-container';
    const tab = document.createElement('div'); tab.className = 'tab active';
    const text = document.createElement('span'); text.className = 'tab-label';
    tab.append(text); tabs.append(tab); title.append(tabs); group.append(title); part.append(group); fresh.root.append(part);
    return text;
  })();
  let freshPrevented = false;
  fresh.root.listeners.get('dblclick')({ button: 0, target: freshTab, preventDefault() { freshPrevented = true; },
    stopImmediatePropagation() {} });
  assert.equal(freshPrevented, true, 'a new profile hides the tool windows on double-click');
  const profileStorage = new Map([[key, 'false']]);
  const workbench = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = text => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === text);
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const buildEditorTab = (host, partClass = 'part editor') => {
    const document = host.root.ownerDocument;
    const part = document.createElement('div'); part.className = partClass;
    const group = document.createElement('div'); group.className = 'editor-group-container';
    const title = document.createElement('div'); title.className = 'title';
    const tabs = document.createElement('div'); tabs.className = 'tabs-container';
    const tab = document.createElement('div'); tab.className = 'tab active';
    const text = document.createElement('span'); text.className = 'tab-label';
    const actions = document.createElement('div'); actions.className = 'tab-actions';
    const close = document.createElement('button'); close.tagName = 'BUTTON';
    actions.append(close); tab.append(text, actions); tabs.append(tab);
    title.append(tabs); group.append(title); part.append(group); host.root.append(part);
    return { text, close, tab };
  };
  const fire = (host, target) => {
    const result = { prevented: false, stopped: false };
    host.root.listeners.get('dblclick')({ button: 0, target,
      preventDefault() { result.prevented = true; },
      stopImmediatePropagation() { result.stopped = true; } });
    return result;
  };
  const tab = buildEditorTab(workbench);
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.deepEqual(fire(workbench, tab.text), { prevented: false, stopped: false });
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  assert.equal(button('Apply').disabled, false);
  button('Cancel').click();
  assert.equal(profileStorage.get(key), 'false');
  assert.deepEqual(fire(workbench, tab.text), { prevented: false, stopped: false });

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.equal(profileStorage.get(key), 'true');
  assert.equal(field().checked, true);
  button('Cancel').click();
  assert.deepEqual(fire(workbench, tab.close), { prevented: false, stopped: false });
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  const panelTab = buildEditorTab(workbench, 'part panel');
  assert.deepEqual(fire(workbench, panelTab.text), { prevented: false, stopped: false });
  assert.deepEqual(fire(workbench, tab.text), { prevented: true, stopped: true });
  await flush();
  assert.equal(workbench.visible.size, 0);
  assert.deepEqual(fire(workbench, tab.text), { prevented: true, stopped: true });
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');

  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  const restoredTab = buildEditorTab(restored);
  assert.deepEqual(fire(restored, restoredTab.text), { prevented: true, stopped: true });
  await flush();
  assert.equal(restored.visible.size, 0, 'the setting survives a new window');
});

test('Menus and Toolbars edits change the real header only after Apply and survive a new window', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const javaToolbar = () => workbench.header.children.find(element => element.className === 'rb-workbench-actions');
  const labels = () => javaToolbar().children.map(toolName);
  const original = labels();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Toolbar', 'Right', 'Run Java'); button('Remove').click();
  assert.deepEqual(labels(), original, 'a draft must not modify the header');
  button('Cancel').click();
  assert.deepEqual(labels(), original);
  assert.equal(profileStorage.has('rocketbrain.workbench.mainToolbar.v1'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Toolbar', 'Right', 'Run Java'); button('Add…').click();
  assert.ok(field('Add Action'));
  button('Build').click();
  button('Move Up').click();
  button('Build').click(); button('Edit Icon…').click();
  field('Action icon').value = 'beaker'; button('Use Icon').click();
  assert.deepEqual(labels(), original);
  button('Apply').click(); await flush();
  assert.equal(dialog() !== undefined, true, 'Apply keeps Settings open');
  assert.deepEqual(labels().slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  assert.match(javaToolbar().children[0].children[0].className, /codicon-beaker/);
  javaToolbar().children[0].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.workbench.build'),
    'the new header button must run its action');
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainToolbar.v1'));
  assert.deepEqual(saved.java.slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  assert.equal(saved.icons['java:Build'], 'beaker');

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.deepEqual(labels().slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  assert.match(javaToolbar().children[0].children[0].className, /codicon-beaker/);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Toolbar'); button('Restore Actions…').click(); button('Restore Selected Toolbar').click();
  assert.deepEqual(labels().slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  button('Apply').click(); await flush();
  assert.deepEqual(labels(), original);
});

test('Main Toolbar catalog adds IDE actions in each mode, filters choices, and rejects foreign saved actions', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const toolbar = (index) => workbench.header.children.filter(element => element.className === 'rb-workbench-actions')[index];
  const labels = index => toolbar(index).children.map(toolName);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  let tree = actionTree(dialog);
  assert.equal(button('Add…').disabled, true, 'Main Menu itself takes no action');
  tree.pick('Main Toolbar', 'Right'); button('Add…').click();
  assert.ok(button('Extract Method'), 'Java editor actions appear beyond the original six');
  assert.equal(button('Open Command Palette'), undefined, 'Code OSS-only commands stay out of the catalog');
  const search = field('Search toolbar actions');
  search.value = 'Rebuild'; search.listeners.get('input')();
  assert.ok(button('Rebuild Project'));
  assert.equal(button('Extract Method'), undefined, 'catalog search narrows the visible choices');
  button('Rebuild Project').click();
  button('Move Up').click();
  button('Rebuild Project').click(); button('Edit Icon…').click();
  field('Action icon').value = 'history'; button('Use Icon').click();
  assert.equal(labels(0).includes('Rebuild Project'), false, 'draft does not change the header');
  tree.pick('Main Toolbar', 'Right', 'Search Everywhere'); button('Add…').click();
  tree.choose('Show Bookmarks').click();
  button('OK').click(); await flush();
  assert.deepEqual(labels(0).slice(0, 4), ['Run Java', 'Debug Java', 'Rebuild Project', 'Stop']);
  assert.match(toolbar(0).children[2].children[0].className, /codicon-history/);
  const common = workbench.header.children.find(element => element.className === 'rb-workbench-utilities');
  assert.ok(common.children.some(element => element.attributes.get('aria-label') === 'Show Bookmarks'));
  toolbar(0).children.find(element => element.attributes.get('aria-label') === 'Rebuild Project').click();
  await flush();
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.java.workbench.rebuildProject'));
  workbench.button('Database Mode').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  tree = actionTree(dialog);
  assert.equal(tree.open('Main Toolbar', 'Right', 'Run SQL'), undefined, 'the toolbar of DataGrip has no action of its own');
  assert.equal(tree.locate(['Main Toolbar', 'Right', 'Run Java']), undefined);
  tree.pick('Main Toolbar', 'Right'); button('Add…').click();
  assert.ok(tree.choose('Query History'));
  tree.choose('Query History').click();
  button('Apply').click(); await flush();
  assert.ok(labels(1).includes('Query History'));
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainToolbar.v1'));
  assert.ok(saved.java.includes('Rebuild Project'));
  assert.equal(saved.icons['java:Rebuild Project'], 'history');
  assert.ok(saved.database.includes('Query History'));
  assert.ok(saved.common.includes('Show Bookmarks'));
  saved.java.push('Open Command Palette');
  profileStorage.set('rocketbrain.workbench.mainToolbar.v1', JSON.stringify(saved));
  workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  assert.ok(labels(1).includes('Query History'));
  assert.equal(labels(0).includes('Open Command Palette'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Toolbar', 'Right', 'Query History'); button('Restore Actions…').click();
  button('Restore Selected Toolbar').click(); button('Apply').click(); await flush();
  assert.equal(labels(1).includes('Query History'), false);
  assert.ok(labels(0).includes('Rebuild Project'), 'restoring Database preserves the Java layout');
});

test('Main Menu edits stage View and Appearance actions, apply to the actual menus, and persist', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const visibleItems = menu => workbench.menuRegistry.getMenuItems(menu)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const ids = menu => visibleItems(menu).filter(item => item.command).map(item => item.command.id);
  const toolbarAction = 'rocketbrain.desktop.toggleToolbar';
  assert.ok(ids('appearance').includes(toolbarAction));

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar'); button('Remove').click();
  assert.ok(ids('appearance').includes(toolbarAction), 'a draft must not change View > Appearance');
  button('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.mainMenu.v1'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar'); button('Remove').click();
  button('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply leaves Settings open');
  assert.equal(ids('appearance').includes(toolbarAction), false);
  actionTree(dialog).pick('Main Menu', 'View'); button('Add…').click();
  actionTree(dialog).choose('Toolbar').click(); button('Move Up').click();
  assert.equal(ids('view').includes(toolbarAction), false, 'the second draft waits for Apply');
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.ok(ids('view').includes(toolbarAction), 'View gains a working action');
  assert.equal(visibleItems('view').at(-2)?.command?.id, toolbarAction,
    'Move Up changes the resulting View menu order');
  assert.equal(ids('appearance').includes(toolbarAction), false);
  assert.ok(profileStorage.has('rocketbrain.workbench.mainMenu.v1'));

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.ok(ids('view').includes(toolbarAction), 'menu changes survive a new window');
  assert.equal(ids('appearance').includes(toolbarAction), false);
  const viewToolbarAction = visibleItems('view').find(item => item.command?.id === toolbarAction);
  assert.equal(viewToolbarAction?.command?.title, 'Toolbar');
  assert.equal(workbench.root.classList.contains('rb-toolbar-hidden'), false);
  await workbench.commands.executeCommand(viewToolbarAction.command.id);
  assert.equal(workbench.root.classList.contains('rb-toolbar-hidden'), true,
    'the action added under View must trigger the real toolbar toggle');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Restore Actions…').click(); button('Restore All Menus').click();
  assert.ok(ids('view').includes(toolbarAction), 'Restore is a draft until Apply');
  button('Apply').click(); await flush();
  assert.equal(ids('view').includes(toolbarAction), false);
  assert.ok(ids('appearance').includes(toolbarAction));
  actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar'); button('Remove').click();
  button('Apply').click(); await flush();
  assert.equal(ids('appearance').includes(toolbarAction), false);
  button('Restore Actions…').click(); button('Restore Selected Menu').click();
  assert.equal(ids('appearance').includes(toolbarAction), false, 'selected restore is staged');
  button('Apply').click(); await flush();
  assert.ok(ids('appearance').includes(toolbarAction));
  actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar'); button('Add…').click();
  actionTree(dialog).choose('Separator').click();
  button('Apply').click(); await flush();
  const appearance = workbench.menuRegistry.getMenuItems('appearance');
  const toolbarIndex = appearance.findIndex(item => item.command?.id === toolbarAction);
  assert.notEqual(appearance[toolbarIndex].group, appearance[toolbarIndex + 1].group,
    'a separator divides the rendered menu groups');
});

test('Main Menu Add Action browses registered categories and searches across them', async () => {
  const workbench = createWorkbench('intellij', false, 1);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = (root, label) => descendants(root).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'File'); button(dialog(), 'Add…').click();
  const popup = descendants(dialog()).find(element => element.classList.contains('rb-settings-menu-add-popup'));
  const categories = descendants(popup).find(element => element.className === 'rb-settings-menu-add-tree');
  const actions = descendants(popup).find(element => element.className === 'rb-settings-menu-add-actions');
  assert.equal(categories.attributes.get('role'), 'tree');
  assert.equal(actions.attributes.get('role'), 'listbox');
  assert.ok(button(categories, 'View › Appearance'));
  button(categories, 'View › Appearance').click();
  assert.ok(button(actions, 'Toolbar'));
  assert.equal(button(actions, 'Project…'), undefined, 'category selection narrows actions');
  const search = descendants(popup).find(element => element.attributes.get('aria-label') === 'Search menu actions');
  search.value = 'Find…'; search.listeners.get('input')();
  assert.ok(button(actions, 'Find…'), 'search can find an action in another category');
  assert.equal(button(actions, 'Toolbar'), undefined);
  search.value = 'Toolbar'; search.listeners.get('input')();
  button(actions, 'Toolbar').click();
  assert.equal(workbench.menuRegistry.getMenuItems('file').some(item => item.command?.id === 'rocketbrain.desktop.toggleToolbar'), false);
  button(dialog(), 'Apply').click(); await flush();
  assert.ok(workbench.menuRegistry.getMenuItems('file').some(item => item.command?.id === 'rocketbrain.desktop.toggleToolbar'));
});

test('Main Menu Add preserves the selected registered action title across restart', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = (root, label) => descendants(root).find(element => element.tag === 'button' && element.textContent === label);
  const title = () => workbench.menuRegistry.getMenuItems('view')
    .find(item => item.command?.id === 'rocketbrain.desktop.newProjectDialog')?.command?.title;
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'View'); button(dialog(), 'Add…').click();
  const popup = descendants(dialog()).find(element => element.classList.contains('rb-settings-menu-add-popup'));
  const categories = descendants(popup).find(element => element.className === 'rb-settings-menu-add-tree');
  const actions = descendants(popup).find(element => element.className === 'rb-settings-menu-add-actions');
  button(categories, 'File › New').click(); button(actions, 'Project…').click();
  assert.equal(actionTree(dialog).selected(), 'Project…', 'the added action is selected in the tree');
  assert.equal(descendants(actions).some(element => element.tag === 'button' && element.textContent === 'Module…'), true,
    'Module… has the New Module window since 0.337.0');
  button(dialog(), 'Apply').click(); await flush();
  assert.equal(title(), 'Project…');
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(title(), 'Project…');
  const spoofed = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  spoofed.view.titles['command:rocketbrain.desktop.newProjectDialog'] = 'Delete Everything';
  profileStorage.set('rocketbrain.workbench.mainMenu.v1', JSON.stringify(spoofed));
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(title(), 'Project…', 'a saved title must match a registered action title');
});

test('Main Menu Edit Icon stages, applies, persists and restores a real menu action icon', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const icon = () => workbench.menuRegistry.getMenuItems('appearance')
    .find(item => item.command?.id === 'rocketbrain.desktop.toggleToolbar')?.command?.icon?.id;
  const choose = value => {
    actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar');
    button('Edit Icon…').click();
    const select = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Menu action icon');
    select.value = value; button('Use Icon').click();
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  choose('history');
  assert.equal(icon(), undefined, 'draft does not change the native menu');
  button('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.mainMenu.v1'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  choose('history'); button('Apply').click(); await flush();
  assert.equal(icon(), 'history');
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  assert.equal(saved.appearance.icons['command:rocketbrain.desktop.toggleToolbar'], 'history');
  button('Cancel').click();
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(icon(), 'history', 'icon survives a new window');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar');
  button('Edit Icon…').click(); button('Use Default Icon').click();
  assert.equal(icon(), 'history');
  button('Apply').click(); await flush();
  assert.equal(icon(), undefined);
  const invalid = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  invalid.appearance.icons['command:rocketbrain.desktop.toggleToolbar'] = 'foreign-icon';
  profileStorage.set('rocketbrain.workbench.mainMenu.v1', JSON.stringify(invalid));
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(icon(), undefined, 'unsupported saved icons are ignored');
});

test('failed Main Menu persistence retains the draft and leaves View unchanged', async () => {
  const profileStorage = new Map();
  profileStorage.set = (key, value) => {
    if (key === 'rocketbrain.workbench.mainMenu.v1') throw Error('storage failed');
    return Map.prototype.set.call(profileStorage, key, value);
  };
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const appearanceIds = () => workbench.menuRegistry.getMenuItems('appearance')
    .filter(item => item.command).map(item => item.command.id);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'View', 'Appearance', 'Toolbar'); button('Remove').click();
  button('Apply').click(); await flush();
  assert.ok(appearanceIds().includes('rocketbrain.desktop.toggleToolbar'));
  assert.equal(button('Apply').disabled, false);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('storage failed')));
});

test('Main Menu offers registered top-level and nested menus with staged cross-menu actions', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const ids = menu => workbench.menuRegistry.getMenuItems(menu).filter(item => item.command).map(item => item.command.id);
  const toolbarAction = 'rocketbrain.desktop.toggleToolbar';

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  const tree = actionTree(dialog);
  tree.open('Main Menu', 'File');
  assert.deepEqual(tree.level(2), ['File', 'Edit', 'View', 'Navigate', 'Code', 'Refactor', 'Build', 'Run', 'Tools',
    'VCS', 'Window', 'Help'], 'Main Menu lists the menu bar as in IntelliJ IDEA');
  for (const path of [['File', 'New'], ['Edit', 'Find'], ['View', 'Tool Windows'], ['Refactor', 'Extract/Introduce'],
    ['Window', 'Active Tool Window']]) assert.ok(tree.open('Main Menu', ...path), `${path.join(' > ')} is in the menu tree`);
  workbench.updateContext('gitOpenRepositoryCount', '1');
  tree.pick('Main Toolbar');
  assert.ok(tree.level(2).includes('Git'), 'the active Git root appears after repository context changes');
  assert.equal(tree.level(2).includes('VCS'), false);
  tree.pick('Main Menu', 'File'); button('Add…').click(); tree.choose('Toolbar').click();
  assert.equal(ids('file').includes(toolbarAction), false, 'Add waits for Apply');
  button('Apply').click(); await flush();
  assert.ok(ids('file').includes(toolbarAction));
  button('Cancel').click();

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.ok(ids('file').includes(toolbarAction), 'File action persists in a new window');
  const fileToolbar = workbench.menuRegistry.getMenuItems('file').find(item => item.command?.id === toolbarAction);
  await workbench.commands.executeCommand(fileToolbar.command.id);
  assert.equal(workbench.root.classList.contains('rb-toolbar-hidden'), true, 'added action runs');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  const newMenu = workbench.menuRegistry.getMenuItems('file').find(item => item.title === 'New').submenu;
  assert.ok(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'));
  actionTree(dialog).pick('Main Menu', 'File', 'New', 'Project…'); button('Remove').click();
  assert.ok(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'), 'nested Remove waits for Apply');
  button('Apply').click(); await flush();
  assert.equal(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'), false);
  button('Restore Actions…').click(); button('Restore Selected Menu').click();
  button('Apply').click(); await flush();
  assert.ok(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'));
});

test('Main Menu retains mode-dependent entries while another mode saves its menu', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const ids = menu => workbench.menuRegistry.getMenuItems(menu).filter(item => item.command &&
    (!item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }))).map(item => item.command.id);
  assert.ok(ids('file').includes('rocketbrain.desktop.projectStructureDialog'));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'File', 'Project Structure…'); button('Remove').click();
  button('Apply').click(); await flush();
  assert.equal(ids('file').includes('rocketbrain.desktop.projectStructureDialog'), false);
  button('Cancel').click();

  workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Menu', 'Edit'); button('Add…').click(); actionTree(dialog).choose('Toolbar').click();
  button('Apply').click(); await flush();
  assert.ok(ids('edit').includes('rocketbrain.desktop.toggleToolbar'));
  button('Cancel').click();

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(ids('file').includes('rocketbrain.desktop.projectStructureDialog'), false,
    'a Java-only hidden action survives a DataGrip save and Java restart');
  assert.ok(ids('edit').includes('rocketbrain.desktop.toggleToolbar'));
});

test('A tree reading its menus while the recorded menus build does not rebuild them again', () => {
  // A status bar widget row creates a context key while the menus build; Code OSS trees read their item menus
  // on every context change.
  let registry, reads = 0;
  const settings = { statusbarEntries: [{ id: 'scm.branch', name: 'Git Branch' }],
    onContextKeyCreated: () => { if (registry && ++reads < 50) registry.getMenuItems('view-item-context'); } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  registry = workbench.menuRegistry;
  workbench.button('Database Mode').click();
  assert.ok(registry.getMenuItems('view-item-context'));
  assert.ok(registry.getMenuItems('editor-context').some(item => item.command?.title === 'Paste'));
  assert.ok(reads < 50, 'the nested read used the menus as they were instead of building them again');
});

test('File Open… runs Rocketbrain project opening, not the macOS-only Code OSS row', () => {
  for (const [mode, id] of [['intellij', 'rocketbrain.java.openProject'], ['datagrip', 'rocketbrain.db.project.open']]) {
    const workbench = createWorkbench(mode, false, 1);
    const open = workbench.menuRegistry.getMenuItems('file').filter(item => item.command && /^Open(…|\.\.\.)$/.test(
      typeof item.command.title === 'string' ? item.command.title : item.command.title?.value))
      .filter(item => item.when?.serialize() !== 'rocketbrain.homeFileMenu == true');
    assert.deepEqual(open.map(item => item.command.id), [id], mode);
  }
});

test('Main menu rows read the active editor through window keys', () => {
  const listeners = [];
  const settings = { activeTextEditorLanguageId: 'java', activeEditor: { resource: { scheme: 'file', path: '/C:/Orders/src/App.java' } },
    onDidActiveEditorChange: listener => { listeners.push(listener); return { dispose() {} }; } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  assert.deepEqual(['langId', 'scheme', 'extname'].map(key => workbench.contextValue(`rocketbrain.activeEditor.${key}`)), ['java', 'file', '.java']);
  const D = workbench.contextKeyExpr;
  workbench.menuRegistry.appendMenuItem('go', { group: '1_main', command: { id: 'rocketbrain.java.fileStructure', title: 'File Structure',
    precondition: D.deserialize('isWorkspaceTrusted && resourceScheme == file && (editorLangId == java || editorLangId == kotlin)') } });
  const row = workbench.menuRegistry.getMenuItems('go').find(item => item.command?.id === 'rocketbrain.java.fileStructure');
  assert.equal(row.command.title, 'File Structure');
  const enabled = () => row.command.precondition.evaluate({ getValue: key => key === 'isWorkspaceTrusted' || workbench.contextValue(key) });
  assert.equal(enabled(), true, 'the menu bar has no editorLangId, but the window key follows the active editor');
  // The condition a recorded row carries itself is read the same way. It sits in a submenu that the main menu makes.
  const under = workbench.menuRegistry.getMenuItems('file').find(item => item.submenu && /^Local History/u.test(String(item.title?.value ?? item.title))).submenu;
  const lines = workbench.menuRegistry.getMenuItems(under).find(item => item.command?.id === 'rocketbrain.localHistory.showSelection');
  assert.equal(lines.command.precondition.evaluate({ getValue: key => workbench.contextValue(key) }), true);
  settings.activeTextEditorLanguageId = 'sql';
  settings.activeEditor = { resource: { scheme: 'file', path: '/C:/Orders/query.sql' } };
  for (const listener of listeners) listener();
  assert.equal(workbench.contextValue('rocketbrain.activeEditor.extname'), '.sql');
  assert.equal(enabled(), false);
});

test('Recent Projects keeps the project list and ends with Manage Projects as in the originals', () => {
  const workbench = createWorkbench('intellij');
  const registry = workbench.menuRegistry;
  registry.appendMenuItem('recent', { group: '1_editor', command: { id: 'workbench.action.reopenClosedEditor', title: 'Reopen Closed Editor' } });
  registry.appendMenuItem('recent', { group: 'y_more', command: { id: 'workbench.action.openRecent', title: 'More...' } });
  registry.appendMenuItem('recent', { group: 'z_clear', command: { id: 'workbench.action.clearRecentFiles', title: 'Clear Recently Opened' } });
  const rows = () => registry.getMenuItems('recent').filter(item => item.command).map(item => [item.command.id, item.command.title]);
  // The menu bar inserts the recent projects above the recent picker.
  assert.deepEqual(rows(), [['workbench.action.openRecent', 'Manage Projects…']]);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.deepEqual(rows(), [['workbench.action.openRecent', 'Manage Projects…']]);
});

test('Context menus follow the recorded IntelliJ IDEA and DataGrip editor, tab and tree menus', () => {
  const workbench = createWorkbench('intellij');
  const { menuRegistry: registry, contextKeyExpr: expr } = workbench;
  const shown = (id, values = {}) => registry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const row = (items, text) => items.find(item => title(item) === text);
  const disabled = item => item.command.precondition?.evaluate({ getValue: () => undefined }) === false;
  // Rocketbrain tree actions as the extension manifest contributes them.
  registry.appendMenuItem('view-item-context', { group: 'navigation@2',
    command: { id: 'rocketbrain.project.openInRightSplit', title: 'Open Project File in Right Split' },
    when: expr.deserialize('view == rocketbrain.project && viewItem == rocketbrain.project.file') });
  registry.appendMenuItem('view-item-context', { group: 'connection@2',
    command: { id: 'rocketbrain.db.explorer.properties', title: 'Data Source Properties' },
    when: expr.deserialize('view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.connectionProfile(?:Active)?$/') });
  registry.appendMenuItem('view-item-context', { group: 'new@1',
    command: { id: 'rocketbrain.db.explorer.newTable', title: 'New Table' },
    when: expr.deserialize('view == rocketbrain.databases && viewItem == rocketbrain.schema') });

  // A Code OSS row that its own condition hides here.
  registry.appendMenuItem('editor-title-context', { group: '5_split', order: 2,
    command: { id: 'workbench.action.splitEditorDown', title: 'Split Down' }, when: expr.deserialize('isMac') });
  const editor = shown('editor-context');
  assert.deepEqual(editor.slice(0, 4).map(title), ['Show Context Actions', 'Paste', 'Copy / Paste Special', 'Add to Agent Context'],
    'without selected text the IntelliJ IDEA editor menu shows Paste but not Cut or Copy');
  const selected = shown('editor-context', { editorHasSelection: true });
  assert.deepEqual(selected.slice(1, 4).map(title), ['Cut', 'Copy', 'Paste']);
  // IntelliJ IDEA 2026.3 with a word selected adds Find in Files and Search with Google and drops Analyze.
  assert.ok(row(selected, 'Find in Files') && row(selected, 'Search with Google') && !row(selected, 'Analyze'));
  assert.ok(row(editor, 'Analyze') && !row(editor, 'Find in Files') && !row(editor, 'Search with Google'));
  assert.equal(row(editor, 'Paste').command.id, 'editor.action.clipboardPasteAction');
  assert.ok(disabled(row(editor, 'Add to Agent Context')), 'a recorded row without an action stays visible and disabled');
  assert.ok(row(editor, 'Refactor').submenu, 'Refactor is a submenu as in the original');
  assert.equal(row(editor, 'Rename…').command.id, 'rocketbrain.refactoring.rename');
  // Every row of Database Explorer opens its own submenus, also where the names of the places begin alike.
  const tree = createWorkbench('datagrip'), inTree = (id, viewItem) => tree.menuRegistry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => ({ view: 'rocketbrain.databases', viewItem })[key] ?? tree.contextValue(key) })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const under = (place, name) => inTree(row(inTree('view-item-context', `rocketbrain.tree.${place}`), name).submenu, `rocketbrain.tree.${place}`).map(title);
  assert.deepEqual(under('mysql.table', 'Object Actions'), ['Modify Comment…', 'Modify Grants…', 'Truncate…', 'Drop Primary Key']);
  assert.deepEqual(under('mysql.tables', 'Object Actions'), ['Truncate…']);
  assert.deepEqual(under('mysql.trigger', 'Object Actions'), ['Drop Primary Key']);
  assert.deepEqual(under('mysql.table', 'New').slice(0, 4), ['Query Console', 'Query File…', 'Column', 'Unique Key']);
  assert.deepEqual(under('mysql.triggers', 'New').slice(0, 3), ['Query Console', 'Query File…', 'Trigger']);
  assert.equal(under('sqlite.foreignKeys', 'New').length, under('sqlite.foreignKey', 'New').length);
  const tab = shown('editor-title-context');
  assert.deepEqual(tab.slice(0, 3).map(title), ['Close', 'Close Other Tabs', 'Close All Tabs']);
  assert.ok(disabled(row(tab, 'Split Down')), 'a recorded row stays in the menu and its hiding condition disables it');
  assert.equal(row(tab, 'Close Other Tabs').command.id, 'workbench.action.closeOtherEditors');
  assert.equal(row(tab, 'Pin Tab').command.id, 'workbench.action.pinEditor');
  // The gutter menu follows the recorded one; the empty part of the tab bar has no menu in either original.
  registry.appendMenuItem('editor-tabs-bar-context', { group: '1_new', command: { id: 'workbench.action.files.newUntitledFile', title: 'New Text File' } });
  const gutter = shown('editor-line-number-context');
  assert.deepEqual(gutter.map(title), ['Add Bookmark', 'Add Mnemonic Bookmark…', 'Soft-Wrap', 'Configure Soft Wraps…', 'Appearance', 'Configure Gutter Icons…']);
  assert.equal(shown('editor-line-number-context', { gitOpenRepositoryCount: 1 }).map(title)[0], 'Annotate with Git Blame');
  assert.equal(row(gutter, 'Add Bookmark').command.id, 'rocketbrain.bookmarks.toggle');
  assert.equal(row(gutter, 'Soft-Wrap').command.id, 'editor.action.toggleWordWrap');
  assert.deepEqual(shown('editor-tabs-bar-context'), []);
  // Rows show the shortcut the original shows, disabled rows included.
  const keys = workbench.menuKeys();
  assert.equal(keys.get(row(editor, 'Show Context Actions').command.id), 'alt+enter');
  assert.equal(keys.get(row(editor, 'Rename…').command.id), 'shift+f6');
  assert.equal(keys.get(row(gutter, 'Add Bookmark').command.id), 'f11');
  // Code OSS's rows that add a breakpoint have the names of IntelliJ IDEA; the fourth one is none of its rows.
  const pushed = [];
  for (const generator of workbench.gutterActions.getGutterActionsGenerators()) generator({}, { push: action => pushed.push(action.label ?? action.id) });
  assert.deepEqual(pushed, ['Add Breakpoint', 'Add Conditional Breakpoint…', 'Add Logging Breakpoint…', 'testing.runAtCursor']);
  // Collapse and Fold Code Block run one action; each row keeps its own recorded shortcut.
  const folding = shown(row(editor, 'Folding').submenu);
  const collapse = row(folding, 'Collapse').command, block = row(folding, 'Fold Code Block').command;
  assert.notEqual(collapse.id, block.id);
  assert.deepEqual([keys.get(collapse.id), keys.get(block.id)], ['ctrl+numpad_subtract', 'ctrl+shift+.']);
  const alias = [collapse.id, block.id].find(id => id.startsWith('rocketbrain.mainMenu.key.'));
  const ran = [];
  workbench.commandRegistry.getCommand(alias).handler({ get: () => ({ executeCommand: (...args) => ran.push(args) }) }, 'menu arg');
  assert.deepEqual(ran, [['editor.fold', 'menu arg']], 'the row runs the action with the menu\'s arguments');

  const projectFile = shown('view-item-context', { view: 'rocketbrain.project', viewItem: 'rocketbrain.project.file' });
  assert.equal(title(projectFile[0]), 'New', 'the Project file menu starts with New');
  assert.equal(row(projectFile, 'Open in Right Split').command.id, 'rocketbrain.project.openInRightSplit');
  assert.equal(row(projectFile, 'Open Project File in Right Split'), undefined, 'the Rocketbrain-only label leaves the recorded menu');
  const table = shown('view-item-context', { view: 'rocketbrain.databases', viewItem: 'rocketbrain.schema' });
  assert.deepEqual(table.map(title).filter(Boolean), ['New Table'], 'tree items without a recorded menu keep their Rocketbrain rows');

  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  const sqlEditor = shown('editor-context');
  assert.equal(row(sqlEditor, 'Execute').command.id, 'rocketbrain.runQuery');
  assert.ok(row(sqlEditor, 'Explain Plan'), 'the DataGrip editor menu has Explain Plan');
  assert.equal(row(sqlEditor, 'Analyze'), undefined, 'the DataGrip editor menu has no Analyze');
  const dataSource = shown('view-item-context', { view: 'rocketbrain.databases', viewItem: 'rocketbrain.connectionProfile' });
  assert.equal(title(dataSource[0]), 'Properties');
  assert.equal(dataSource[0].command.id, 'rocketbrain.db.explorer.properties');
  assert.equal(title(dataSource.at(-1)), 'Remove Data Source…');
  assert.equal(row(dataSource, 'Data Source Properties'), undefined);
});

test('Code, Refactor, Build and Tools main menus follow the recorded IntelliJ IDEA menus and leave DataGrip', async () => {
  const workbench = createWorkbench('intellij');
  const menu = id => workbench.menuRegistry.getMenuItems({ id });
  const ids = id => menu(id).filter(item => item.command).map(item => item.command.id);
  const roots = () => workbench.menuRegistry.getMenuItems('main')
    .filter(item => item.submenu).map(item => item.submenu.id ?? item.submenu);
  const code = 'RocketbrainCodeMenu', refactor = 'RocketbrainRefactorMenu';
  const extract = 'RocketbrainRefactorExtractMenu', build = 'RocketbrainBuildMenu';
  const tools = 'RocketbrainToolsMenu';
  assert.deepEqual([code, refactor, build, tools].filter(id => roots().includes(id)),
    [code, refactor, build, tools]);
  const orders = Object.fromEntries(workbench.menuRegistry.getMenuItems('main')
    .filter(item => item.submenu)
    .map(item => [item.submenu.id ?? item.submenu, item.order]));
  assert.deepEqual([orders[code], orders[refactor], orders[build], orders[tools]],
    [5.1, 5.2, 5.3, 6.5], 'new roots bracket the native Run menu and precede VCS');
  assert.equal(roots().includes('MenubarSelectionMenu'), false);
  assert.equal(roots().includes('MenubarTerminalMenu'), false);
  assert.ok(ids(code).includes('rocketbrain.desktop.reformat'));
  assert.ok(ids(code).includes('rocketbrain.java.generateMembers'));
  // The rows show the recorded IntelliJ IDEA shortcuts.
  assert.equal(workbench.menuKeys().get('rocketbrain.desktop.reformat'), 'ctrl+alt+l');
  assert.equal(workbench.menuKeys().get('rocketbrain.java.generateMembers'), 'alt+insert');
  // A row the original shows without a shortcut, such as Edit > Copy Path/Reference…, shows none.
  assert.equal(workbench.menuKeys().get('rocketbrain.project.copyEditorPath'), '');
  assert.ok(ids(code).includes('rocketbrain.java.implementMethods'));
  assert.ok(ids(code).includes('rocketbrain.java.overrideMethods'));
  assert.ok(ids(refactor).includes('rocketbrain.java.changeSignature'));
  assert.ok(ids(refactor).includes('rocketbrain.java.encapsulateFields'));
  const extractRow = () => menu(refactor).find(item => item.title === 'Extract/Introduce');
  assert.ok(extractRow().submenu, 'IntelliJ IDEA 2026.3 names the submenu Extract/Introduce');
  assert.ok(ids(extractRow().submenu.id).includes('rocketbrain.java.extractMethod'));
  assert.ok(ids(build).includes('rocketbrain.java.workbench.build'));
  assert.equal(ids(tools).includes('workbench.action.terminal.new'), false, 'the recorded Tools menu has no Terminal row');
  assert.deepEqual(menu(code).filter(item => item.command).slice(0, 4).map(item => item.command.title),
    ['Override Methods…', 'Implement Methods…', 'Delegate Methods…', 'Generate…'], 'Code starts in the recorded order');
  const delegate = menu(code).find(item => item.command?.title === 'Delegate Methods…');
  assert.equal(delegate.command.precondition.evaluate({ getValue: () => undefined }), false,
    'a recorded row without a Rocketbrain action stays visible and disabled');
  const selectedBuild = menu(build).find(item => item.command?.id === 'rocketbrain.java.workbench.build');
  await workbench.commands.executeCommand(selectedBuild.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.java.workbench.build'));
  const selectedEncapsulate = menu(refactor).find(item => item.command?.id === 'rocketbrain.java.encapsulateFields');
  await workbench.commands.executeCommand(selectedEncapsulate.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.java.encapsulateFields'));

  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  for (const id of [code, refactor, build, tools]) assert.equal(roots().includes(id), false, `DataGrip has no ${id} root`);
  assert.equal(roots().includes('MenubarSelectionMenu'), false);
  assert.equal(roots().includes('MenubarTerminalMenu'), false);
  const edit = workbench.menuRegistry.getMenuItems('edit');
  const reformat = edit.find(item => item.command?.title === 'Reformat Code');
  assert.equal(reformat.command.id, 'rocketbrain.sql.format', 'DataGrip Edit > Reformat Code runs the SQL formatter');
  await workbench.commands.executeCommand(reformat.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.sql.format'));
  const sqlRefactor = edit.find(item => item.title === 'Refactor').submenu;
  const cte = workbench.menuRegistry.getMenuItems(sqlRefactor).find(item => item.command?.title === 'Subquery as CTE');
  assert.equal(cte.command.id, 'rocketbrain.sql.extractSubqueryAsCte');
  assert.ok(workbench.menuRegistry.getMenuItems('file').some(item =>
    item.command?.id === 'rocketbrain.desktop.dataSourcesDialog' && item.command.title === 'Data Sources…'));
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  assert.ok(roots().includes(build));
  assert.ok(ids(extractRow().submenu.id).includes('rocketbrain.java.extractMethod'));
});

test('Copy… of DataGrip copies the item of the Files view', () => {
  const workbench = createWorkbench('datagrip', false, 1);
  assert.ok(workbench.menuRegistry.getMenuItems({ id: 'RocketbrainRefactorMenu' }).some(item => item.command?.id === 'rocketbrain.db.files.copyItem'));
});

test('failed Main Toolbar persistence keeps the Settings draft and the current header', async () => {
  let fail = false;
  const profileStorage = new Map([['rocketbrain.workbench.mainToolbar.v1', JSON.stringify({ database: ['Run SQL'] })]]), before = profileStorage.get('rocketbrain.workbench.mainToolbar.v1');
  const set = profileStorage.set.bind(profileStorage);
  profileStorage.set = (key, value) => {
    if (fail && key === 'rocketbrain.workbench.mainToolbar.v1') throw Error('storage failed');
    return set(key, value);
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const toolbar = () => workbench.header.children.filter(element => element.className === 'rb-workbench-actions')[1];
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  actionTree(dialog).pick('Main Toolbar', 'Right', 'Run SQL'); button('Remove').click();
  fail = true; button('OK').click(); await flush();
  assert.ok(dialog(), 'failed OK keeps the dialog open');
  assert.equal(button('Apply').disabled, false);
  assert.ok(toolbar().children.some(element => element.attributes.get('aria-label') === 'Run SQL'));
  assert.equal(profileStorage.get('rocketbrain.workbench.mainToolbar.v1'), before);
  fail = false; button('Apply').click(); await flush();
  assert.equal(toolbar().children.some(element => element.attributes.get('aria-label') === 'Run SQL'), false);
  button('Cancel').click();
});

test('the strip beside the header opens the menu of the toolbar and not the one of Code OSS', () => {
  const workbench = createWorkbench('intellij', false, 1);
  const bar = workbench.part('workbench.parts.titlebar');
  let stopped = 0;
  const press = target => bar.listeners.get('contextmenu')({ clientX: 120, clientY: 2, target, preventDefault() { stopped++; }, stopImmediatePropagation() { stopped++; } });
  press(workbench.header); assert.equal(stopped, 0, 'the header has its own');
  press(bar); assert.equal(stopped, 2);
  assert.equal(workbench.root.querySelector('.rb-tool-window-context-menu')?.attributes.get('aria-label'), 'Main Toolbar');
});

test('right-clicking the header opens Customize Toolbar at its actual location', async () => {
  const workbench = createWorkbench('intellij');
  let prevented = 0;
  workbench.header.listeners.get('contextmenu')({ clientX: 120, clientY: 30,
    preventDefault() { prevented++; }, stopPropagation() {} });
  const menu = workbench.root.querySelector('.rb-tool-window-context-menu');
  assert.equal(prevented, 1);
  assert.equal(menu?.attributes.get('role'), 'menu');
  menu.children.find(child => child.textContent === 'Customize Toolbar…').click(); await flush();
  assert.equal(workbench.root.querySelector('.rb-tool-window-context-menu'), undefined);
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(dialog);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const rows = descendants(dialog).filter(element => element.className === 'rb-actions-tree-row');
  assert.equal(rows.find(row => row.attributes.get('aria-selected') === 'true')?.textContent, 'Main Toolbar');
  assert.ok(rows.some(row => row.textContent === 'Run Java'), 'the editable part of Main Toolbar is open');
});

test('Menus and Toolbars is one action tree with the groups, toolbar and keys of each original', async () => {
  // orig-idea/settings-menus-toolbars-groups-0233.txt, orig-dg/settings-menus-toolbars-groups-0233.txt
  const groups = {
    intellij: ['Main Menu', 'Main Toolbar', 'Editor Popup Menu', 'Editor Gutter Popup Menu', 'Editor Tab Popup Menu',
      'Project View Popup Menu', 'Scope View Popup Menu', 'Navigation Bar Popup Menu', 'Navigation Bar Toolbar',
      'Debug Header More Popup', 'Debug Header Toolbar', 'Debug Watches Toolbar', 'File History Toolbar',
      'Floating Code Toolbar', 'Floating Code Toolbar Web', 'Manage Columns Popup', 'Markdown Editor Floating Toolbar',
      'Quick Actions Popup Toolbar', 'Run Tool Window Header More Popup', 'Run Tool Window Header Toolbar',
      'VCS Local Changes Toolbar'],
    datagrip: ['Main Menu', 'Main Toolbar', 'Editor Popup Menu', 'Editor Gutter Popup Menu', 'Editor Tab Popup Menu',
      'Project View Popup Menu', 'Scope View Popup Menu', 'Navigation Bar Popup Menu', 'Navigation Bar Toolbar',
      'Debug Header More Popup', 'Debug Header Toolbar', 'Debug Watches Toolbar', 'Explain Plan', 'File History Toolbar',
      'Floating Code Toolbar', 'Manage Columns Popup', 'Markdown Editor Floating Toolbar', 'Quick Actions Popup Toolbar',
      'Run Tool Window Header More Popup', 'Run Tool Window Header Toolbar', 'SQL Floating Toolbar'],
  };
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode, false, 1);
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
    const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
    const tree = actionTree(dialog);
    assert.deepEqual(tree.level(1), groups[mode]);
    assert.equal(tree.selected(), 'Main Menu');
    const tools = descendants(dialog()).find(element => element.className === 'rb-actions-toolbar-buttons').children
      .filter(element => element.tag === 'button').map(element => element.textContent);
    assert.deepEqual(tools, ['Add…', 'Edit Icon…', 'Move Up', 'Move Down', 'Remove', 'Restore Actions…']);
    assert.equal(['Edit Icon…', 'Move Up', 'Move Down', 'Remove'].some(label => !button(label).disabled), false,
      'a group row offers no item actions');
    const editorPopup = tree.rows().find(row => row.textContent === 'Editor Popup Menu');
    assert.equal(editorPopup.attributes.get('aria-disabled'), 'true', 'a group without Rocketbrain actions is disabled');
    assert.equal(editorPopup.attributes.has('aria-expanded'), false);

    tree.open('Main Toolbar', 'Left');
    assert.deepEqual(tree.level(2), ['Left', 'Center', 'Right']);
    tree.open('Main Toolbar', 'Center', 'x');
    assert.deepEqual(tree.level(3), mode === 'datagrip'
      ? ['Single Tool Window Bar', 'File Name Widget (when editor tabs are hidden or “Always show full path” is enabled)']
      : ['File Name Widget (when editor tabs are hidden or “Always show full path” is enabled)']);
    assert.ok(tree.rows().filter(row => row.attributes.get('aria-level') === '3')
      .every(row => row.attributes.get('aria-disabled') === 'true'), 'recorded Center widgets are disabled');
    tree.pick('Main Toolbar', 'Right', mode === 'datagrip' ? 'Search Everywhere' : 'Run Java');
    assert.equal(button('Remove').disabled, false);
    assert.equal(button('Move Up').disabled, true, 'the first action cannot move up');
    button('Add…').click();
    const page = descendants(dialog()).find(element => element.className === 'rb-actions-tree').parentElement;
    const order = page.children.map(element => element.className.split(' ')[0]);
    assert.ok(order.indexOf('rb-settings-toolbar-popup') >= 0 &&
      order.indexOf('rb-settings-toolbar-popup') < order.indexOf('rb-actions-tree'), 'the popup opens over the tree, not below it');
    descendants(dialog()).filter(element => element.tag === 'button' && element.textContent === 'Cancel').at(0).click();

    // Keys move through the visible rows and open or close a group, as in the original tree.
    tree.pick('Main Menu');
    const key = name => tree.rows().find(row => row.attributes.get('aria-selected') === 'true')
      .listeners.get('keydown')({ key: name, preventDefault() {} });
    key('ArrowDown'); assert.equal(tree.selected(), 'Main Toolbar');
    key('ArrowLeft'); assert.equal(tree.locate(['Main Toolbar']).attributes.get('aria-expanded'), 'false');
    key('ArrowRight'); assert.equal(tree.locate(['Main Toolbar']).attributes.get('aria-expanded'), 'true');
    key('ArrowRight'); assert.equal(tree.selected(), 'Left');
    key('ArrowLeft'); assert.equal(tree.selected(), 'Main Toolbar');
    key('Home'); assert.equal(tree.selected(), 'Main Menu');
    assert.equal(workbench.root.ownerDocument.activeElement, tree.rows().find(row => row.attributes.get('aria-selected') === 'true'),
      'the selected row keeps the keyboard');

    const filter = field('Filter actions');
    filter.value = 'project widget'; filter.listeners.get('input')();
    assert.deepEqual(tree.rows().map(row => row.textContent), ['Main Toolbar', 'Left', 'Project Widget'],
      'the filter keeps matching rows with the groups above them');
    filter.value = ''; filter.listeners.get('input')();
    assert.deepEqual(tree.level(1), groups[mode]);
    button('Cancel').click();
  }
});

test('Settings rows whose recorded name ends with a colon do not get a second one', async () => {
  const keys = ['rocketbrain.database.executeCaretInside', 'rocketbrain.database.executeCaretOutside',
    'rocketbrain.database.executeSelection', 'rocketbrain.database.openResultsInNewTab'];
  const configurationService = { keys: () => ({ default: keys }), inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' });
  // Caption rows (Shortcut:) already show the recorded name as it is.
  const rows = descendants(dialog()).filter(element => element.dataset?.kind &&
    !['checkbox', 'caption'].includes(element.dataset.kind));
  const named = rows.map(row => [row, row.children.find(child => child.className.split(/\s+/).includes('rb-settings-field-name'))])
    .filter(([, name]) => name);
  assert.ok(named.some(([, name]) => name.textContent === 'When caret inside statement execute:'));
  for (const [row, name] of named) {
    assert.equal(row.classList.contains('rb-settings-punctuated'), name.textContent.endsWith(':'), name.textContent);
  }
  const css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-settings-field\.rb-settings-punctuated\[data-kind\]:not\(\[data-kind="checkbox"\]\) > \.rb-settings-field-name::after \{\n\tcontent: '';/);
});

// The rows of the menu of the main toolbar, with those of its submenus after their own.
const toolbarMenu = (workbench, point = { clientX: 120, clientY: 30 }) => {
  workbench.header.listeners.get('contextmenu')({ ...point, preventDefault() {}, stopPropagation() {} });
  const menu = workbench.root.querySelector('.rb-tool-window-context-menu'), rows = [];
  const walk = (container, above) => { for (const child of container.children) {
    if (child.className === 'rb-tool-window-context-separator') rows.push({ title: '-' });
    else if (child.className === 'rb-tool-window-context-parent') { rows.push({ title: child.children[0].textContent + ' ▸', item: child.children[0] }); walk(child.children[1], child.children[0].textContent); }
    else rows.push({ title: child.textContent, above, off: child.disabled, checked: child.attributes.get('aria-checked'), item: child });
  } };
  walk(menu); return rows;
};

test('the menu of the main toolbar has the rows of the original', async () => {
  const add = ['Back / Forward', 'Update Project / Push', 'Commit…', 'Show History…', 'Rollback…', 'Build'], places = ['Main Menu ▸', 'Hide under Hamburger Button', 'Merge with Main Toolbar', 'Show above Main Toolbar', '-', 'Change Project Color', 'Set Custom Project Icon…', 'Show Project Gradient'];
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode, false, 1), rows = toolbarMenu(workbench);
    assert.deepEqual(rows.map(row => row.title), ['Customize Toolbar…', 'Add Action to Main Toolbar ▸', ...add, ...mode === 'datagrip' ? ['Run Widget'] : [], 'Save All', ...places]);
    assert.deepEqual(rows.filter(row => row.off).map(row => row.title), ['Show History…', 'Rollback…', ...mode === 'datagrip' ? ['Build', 'Run Widget'] : [], ...places.slice(5)]);
    assert.deepEqual(rows.filter(row => row.checked === 'true').map(row => row.title), ['Hide under Hamburger Button']);
    for (const title of ['Merge with Main Toolbar', 'Hide under Hamburger Button']) {
      toolbarMenu(workbench).find(row => row.title === title).item.click(); await flush();
      assert.deepEqual(toolbarMenu(workbench).filter(row => row.checked === 'true').map(row => row.title), [title]);
    }
  }
});

test('Add Action puts a button on the main toolbar and keeps it for each mode', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const toolbarLabels = index => workbench.header.children.filter(child => child.className === 'rb-workbench-actions')[index].children.map(child => child.attributes.get('aria-label') || child.textContent);
  const row = title => toolbarMenu(workbench).find(item => item.title === title);
  row('Build').item.click(); await flush();
  assert.equal(workbench.root.querySelector('.rb-tool-window-context-menu'), undefined);
  assert.ok(toolbarLabels(0).includes('Build'));
  assert.ok(JSON.parse(profileStorage.get('rocketbrain.workbench.mainToolbar.v1')).java.includes('Build'));
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.ok(toolbarLabels(0).includes('Build'), 'the added button survives reopening');
  assert.equal(row('Build').off, true, 'an action on the bar cannot be added again');
  workbench.button('Database Mode').click(); await flush();
  row('Back / Forward').item.click(); await flush();
  assert.deepEqual(toolbarLabels(1).slice(-2), ['Back', 'Forward']);
  workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  assert.deepEqual(toolbarLabels(1).slice(-2), ['Back', 'Forward']);
  assert.ok(toolbarLabels(0).includes('Build') && !toolbarLabels(0).includes('Back'), 'each mode has its own bar');
});

test('Add Action says when the toolbar cannot be saved', () => {
  const profileStorage = new Map(), errors = [];
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage, onNotificationError: error => errors.push(error) });
  const originalSet = profileStorage.set.bind(profileStorage);
  profileStorage.set = (key, value) => {
    if (key === 'rocketbrain.workbench.mainToolbar.v1') throw new Error('storage unavailable');
    return originalSet(key, value);
  };
  toolbarMenu(workbench).find(row => row.title === 'Build').item.click();
  assert.equal(profileStorage.has('rocketbrain.workbench.mainToolbar.v1'), false);
  assert.equal(errors.length, 1);
  assert.equal(toolbarMenu(workbench).find(row => row.title === 'Build').off, false, 'it can be tried again');
});

test('Keymap stages edits, checks conflicts, applies through persistent bindings, and survives reopening', async () => {
  const rows = [
    { command: 'rocketbrain.desktop.settingsDialog', isDefault: true, when: undefined,
      resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+alt+s' } },
    { command: 'rocketbrain.desktop.focusProjectToolWindow', isDefault: true, when: undefined,
      resolvedKeybinding: { getUserSettingsLabel: () => 'alt+1' } },
  ];
  const writes = [];
  const keybindingService = {
    getKeybindings: () => rows, customKeybindingsCount: () => rows.filter(item => !item.isDefault).length,
    resolveUserBinding: value => /^(ctrl|alt)(\+(ctrl|alt|shift))?\+[a-z0-9]$/.test(value)
      ? [{ getUserSettingsLabel: () => value }] : [],
  };
  const keybindingEditingService = {
    async addKeybinding(item, key) {
      writes.push(['add', item.command, key]);
      rows.push({ command: item.command, isDefault: false, when: item.when,
        resolvedKeybinding: { getUserSettingsLabel: () => key } });
    },
    async editKeybinding(item, key) { writes.push(['edit', item.command, key]); item.resolvedKeybinding = { getUserSettingsLabel: () => key }; },
    async removeKeybinding(item) { writes.push(['remove', item.command]); rows.splice(rows.indexOf(item), 1); },
    async resetKeybinding(item) { writes.push(['reset', item.command]); rows.splice(rows.indexOf(item), 1); },
  };
  const settings = { keybindingService, keybindingEditingService };
  let workbench = createWorkbench('intellij', false, 1, [], settings);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const capture = (command, key, modifiers) => {
    const input = field(`Shortcut for ${command}`);
    input.listeners.get('keydown')({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
      preventDefault() {}, stopPropagation() {}, ...modifiers });
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const filter = field('Search actions and shortcuts'); filter.value = 'settingsDialog'; filter.listeners.get('input')();
  assert.ok(field('Add Shortcut: rocketbrain.desktop.settingsDialog'));
  assert.ok(descendants(dialog()).some(element => element.className === 'rb-settings-keymap-action' &&
    element.attributes.get('title') === 'rocketbrain.desktop.settingsDialog'), 'menu actions show their registered labels');
  field('Add Shortcut: rocketbrain.desktop.settingsDialog').click();
  capture('rocketbrain.desktop.settingsDialog', 'b', { ctrlKey: true });
  assert.equal(field('Shortcut for rocketbrain.desktop.settingsDialog').value, 'ctrl+b');
  button('Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  field('Add Shortcut: rocketbrain.desktop.settingsDialog').click();
  capture('rocketbrain.desktop.settingsDialog', 'b', { ctrlKey: true });
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [['add', 'rocketbrain.desktop.settingsDialog', 'ctrl+b']]);
  assert.ok(dialog(), 'Apply keeps Settings open');
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Windows (custom shortcuts)')));
  button('Cancel').click();

  workbench = createWorkbench('intellij', false, 1, [], settings);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const search = field('Search actions and shortcuts'); search.value = 'focusProjectToolWindow'; search.listeners.get('input')();
  field('Add Shortcut: rocketbrain.desktop.focusProjectToolWindow').click();
  capture('rocketbrain.desktop.focusProjectToolWindow', 'b', { ctrlKey: true });
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Also bound to: rocketbrain.desktop.settingsDialog')));
  button('OK').click(); await flush();
  assert.ok(dialog(), 'an unreviewed collision does not close Settings');
  assert.match(String(descendants(dialog()).find(element => element.attributes.get('role') === 'status')?.textContent), /Review the shortcut conflict/);
  field('Keep conflicting shortcut for rocketbrain.desktop.focusProjectToolWindow').checked = true;
  field('Keep conflicting shortcut for rocketbrain.desktop.focusProjectToolWindow').listeners.get('change')();
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(writes.at(-1), ['add', 'rocketbrain.desktop.focusProjectToolWindow', 'ctrl+b']);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const settingsFilter = field('Search actions and shortcuts'); settingsFilter.value = 'settingsDialog';
  settingsFilter.listeners.get('input')();
  field('Reset Shortcut: rocketbrain.desktop.settingsDialog').click();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Pending reset'));
  field('Undo Shortcut Change: rocketbrain.desktop.settingsDialog').click();
  assert.equal(button('Apply').disabled, true);
  field('Reset Shortcut: rocketbrain.desktop.settingsDialog').click();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.at(-1), ['reset', 'rocketbrain.desktop.settingsDialog']);
  field('Change Shortcut: rocketbrain.desktop.settingsDialog').click();
  capture('rocketbrain.desktop.settingsDialog', 'd', { ctrlKey: true });
  button('OK').click(); await flush();
  assert.deepEqual(writes.at(-1), ['edit', 'rocketbrain.desktop.settingsDialog', 'ctrl+d']);
  assert.equal(dialog(), undefined);
});

test('IDEA and DataGrip Keymap tree handles physical NumPad expand/collapse, selection, Enter edit, and Cancel', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const writes = [];
    const item = { command: 'rocketbrain.desktop.settingsDialog', isDefault: true, when: undefined,
      resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+alt+s' } };
    const workbench = createWorkbench(mode, false, 1, [], {
      keybindingService: { getKeybindings: () => [item], customKeybindingsCount: () => 0,
        resolveUserBinding: () => [] },
      keybindingEditingService: { async addKeybinding(...args) { writes.push(['add', ...args]); },
        async editKeybinding(...args) { writes.push(['edit', ...args]); },
        async removeKeybinding(...args) { writes.push(['remove', ...args]); },
        async resetKeybinding(...args) { writes.push(['reset', ...args]); } },
    });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const find = predicate => descendants(dialog()).find(predicate);
    const field = label => find(element => element.attributes.get('aria-label') === label);
    const button = label => find(element => element.tag === 'button' && element.textContent === label);
    const tree = () => field('Keymap actions');
    const nodes = () => descendants(tree()).filter(element => element.attributes.get('role') === 'treeitem');
    const keydown = (element, key, code, modifiers = {}) => {
      let prevented = false;
      element.listeners.get('keydown')({ target: element, key, code, ctrlKey: false, altKey: false,
        shiftKey: false, metaKey: false, preventDefault() { prevented = true; }, stopPropagation() {}, ...modifiers });
      return prevented;
    };

    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
    assert.equal(tree().attributes.get('role'), 'tree', mode);
    assert.equal(button('Expand All').parentElement.attributes.get('role'), 'toolbar', mode);
    const search = field('Search actions and shortcuts'); search.value = 'settingsDialog';
    search.listeners.get('input')();
    assert.equal(nodes().length, 2, mode);
    let category = nodes()[0], action = nodes()[1];
    assert.equal(category.attributes.get('aria-expanded'), 'true', mode);
    assert.equal(category.attributes.get('aria-selected'), 'true', mode);

    assert.equal(keydown(category, '-', 'NumpadSubtract', { ctrlKey: true }), true, mode);
    category = nodes()[0];
    assert.equal(nodes().length, 1, mode);
    assert.equal(category.attributes.get('aria-expanded'), 'false', mode);
    assert.equal(workbench.activeElement, category, mode);
    assert.equal(keydown(category, '-', 'Minus', { ctrlKey: true }), false, mode);
    assert.equal(category.attributes.get('aria-expanded'), 'false', mode);
    assert.equal(keydown(category, '+', 'NumpadAdd', { ctrlKey: true }), true, mode);
    category = nodes()[0]; action = nodes()[1];
    assert.equal(category.attributes.get('aria-expanded'), 'true', mode);
    assert.equal(keydown(category, 'ArrowDown', 'ArrowDown'), true, mode);
    assert.equal(workbench.activeElement, action, mode);
    assert.equal(action.attributes.get('aria-selected'), 'true', mode);
    assert.equal(button('Edit Shortcut').disabled, false, mode);
    assert.equal(keydown(action, '-', 'NumpadSubtract', { ctrlKey: true }), true, mode);
    assert.equal(nodes().length, 1, mode);
    assert.equal(workbench.activeElement, nodes()[0], mode);
    button('Expand All').click();
    assert.equal(nodes().length, 2, mode);
    category = nodes()[0]; action = nodes()[1];
    assert.equal(keydown(category, 'ArrowDown', 'ArrowDown'), true, mode);
    assert.equal(keydown(action, 'Enter', 'Enter'), true, mode);
    assert.equal(workbench.activeElement, field('Shortcut for rocketbrain.desktop.settingsDialog'), mode);
    assert.equal(button('Apply').disabled, false, mode);
    button('Cancel').click();
    assert.equal(dialog(), undefined, mode);
    assert.deepEqual(writes, [], mode);

    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
    const reopened = field('Search actions and shortcuts'); reopened.value = 'settingsDialog';
    reopened.listeners.get('input')();
    assert.equal(nodes().length, 2, mode);
    button('Collapse All').click();
    assert.equal(nodes().length, 1, mode);
    button('Expand All').click();
    assert.equal(nodes().length, 2, mode);
    nodes()[1].click();
    button('Edit Shortcut').click();
    assert.ok(field('Shortcut for rocketbrain.desktop.settingsDialog'), mode);
    button('Cancel').click();
  }
});

test('JetBrains Keymap import previews selections, blocks collisions, and rolls back failed native writes', async () => {
  const when = { serialize: () => 'editorTextFocus' };
  const binding = (command, key, isDefault = true) => ({ command, isDefault, when,
    resolvedKeybinding: { getUserSettingsLabel: () => key } });
  const rows = [binding('rocketbrain.goToDeclarationOrUsages', 'ctrl+b'),
    binding('rocketbrain.recentFiles', 'ctrl+e'), binding('other.action', 'ctrl+f')];
  const writes = [], cancelled = [];
  let fail = true;
  const settings = {
    keybindingService: {
      getKeybindings: () => rows, customKeybindingsCount: () => rows.filter(row => !row.isDefault).length,
      resolveUserBinding: key => [{ getUserSettingsLabel: () => key }],
    },
    keybindingEditingService: {
      async addKeybinding(item, key) {
        writes.push(['add', item.command, key]);
        if (fail && key === 'ctrl+alt+e') throw Error('simulated save failure');
        rows.push(binding(item.command, key, false));
      },
      async removeKeybinding(item) {
        writes.push(['remove', item.command, item.resolvedKeybinding.getUserSettingsLabel()]);
        const index = rows.findIndex(row => !row.isDefault && row.command === item.command &&
          row.resolvedKeybinding.getUserSettingsLabel() === item.resolvedKeybinding.getUserSettingsLabel());
        if (index >= 0) rows.splice(index, 1);
      },
    },
    externalCommands: {
      'rocketbrain.desktop.jetbrainsKeymap.sources': () => [{ id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false }],
      'rocketbrain.desktop.jetbrainsKeymap.previewProfile': () => ({ token: 'review-keymap', source: 'IntelliJ IDEA',
        name: 'Custom', skipped: 10, entries: [
          { id: 'declaration', actionId: 'GotoDeclaration', command: 'rocketbrain.goToDeclarationOrUsages',
            defaultKey: 'ctrl+b', key: 'ctrl+shift+b', label: 'Go to Declaration or Usages' },
          { id: 'recent', actionId: 'RecentFiles', command: 'rocketbrain.recentFiles',
            defaultKey: 'ctrl+e', key: 'ctrl+alt+e', label: 'Recent Files' },
          { id: 'collision', actionId: 'RecentFiles', command: 'rocketbrain.recentFiles',
            defaultKey: 'ctrl+e', key: 'ctrl+f', label: 'Recent Files' },
        ] }),
      'rocketbrain.desktop.jetbrainsKeymap.validate': () => true,
      'rocketbrain.desktop.jetbrainsKeymap.cancel': token => cancelled.push(token),
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  button('Import JetBrains Keymap…').click(); await flush();
  button('IntelliJ IDEA 2026.3').click(); await flush();
  assert.equal(button('☐ Recent Files: ctrl+f · Also bound to other.action.').disabled, true);
  button('☐ Go to Declaration or Usages: ctrl+shift+b').click();
  button('Cancel Keymap Preview').click(); await flush();
  assert.deepEqual(writes, []);
  assert.deepEqual(cancelled, ['review-keymap']);

  button('IntelliJ IDEA 2026.3').click(); await flush();
  button('☐ Go to Declaration or Usages: ctrl+shift+b').click();
  button('☐ Recent Files: ctrl+alt+e').click();
  button('Import Selected Shortcuts').click(); await flush();
  assert.deepEqual(rows.filter(row => !row.isDefault), []);
  assert.deepEqual(writes, [
    ['add', 'rocketbrain.goToDeclarationOrUsages', 'ctrl+shift+b'],
    ['add', 'rocketbrain.recentFiles', 'ctrl+alt+e'],
    ['remove', 'rocketbrain.recentFiles', 'ctrl+alt+e'],
    ['remove', 'rocketbrain.goToDeclarationOrUsages', 'ctrl+shift+b'],
  ]);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('attempted shortcuts were restored')));
  button('☑ Recent Files: ctrl+alt+e').click();
  fail = false;
  button('Import Selected Shortcuts').click(); await flush();
  assert.deepEqual(rows.filter(row => !row.isDefault).map(row => row.command), ['rocketbrain.goToDeclarationOrUsages']);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('1 selected shortcuts imported')));
  button('Cancel').click();
});

test('JetBrains Keymap import never removes an older custom key for the same command and context', async () => {
  const when = { serialize: () => 'editorTextFocus' };
  const entry = { id: 'declaration', actionId: 'GotoDeclaration', command: 'rocketbrain.goToDeclarationOrUsages',
    defaultKey: 'ctrl+b', key: 'ctrl+shift+b', label: 'Go to Declaration or Usages' };
  const defaultRow = { command: entry.command, isDefault: true, when,
    resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+b' } };
  const older = { command: entry.command, isDefault: false, when,
    resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+alt+b' } };
  const rows = [defaultRow, older], writes = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    keybindingService: { getKeybindings: () => rows, customKeybindingsCount: () => rows.length - 1,
      resolveUserBinding: key => [{ getUserSettingsLabel: () => key }] },
    keybindingEditingService: {
      async addKeybinding() { writes.push('add'); },
      async removeKeybinding() { writes.push('remove'); },
    },
    externalCommands: {
      'rocketbrain.desktop.jetbrainsKeymap.sources': () => [{ id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false }],
      'rocketbrain.desktop.jetbrainsKeymap.previewProfile': () => ({ token: 'review-older', source: 'IntelliJ IDEA',
        name: 'Custom', skipped: 0, entries: [entry] }),
      'rocketbrain.desktop.jetbrainsKeymap.cancel': () => true,
      'rocketbrain.desktop.jetbrainsKeymap.validate': () => true,
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  button('Import JetBrains Keymap…').click(); await flush();
  button('IntelliJ IDEA 2026.3').click(); await flush();
  assert.equal(button('☐ Go to Declaration or Usages: ctrl+shift+b · This action already has a custom shortcut. Change it manually in Keymap.').disabled, true);
  assert.deepEqual(writes, []);
  rows.pop();
  button('IntelliJ IDEA 2026.3').click(); await flush();
  button('☐ Go to Declaration or Usages: ctrl+shift+b').click();
  rows.push(older);
  button('Import Selected Shortcuts').click(); await flush();
  assert.deepEqual(writes, []);
  assert.equal(rows.at(-1), older);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('already has a custom shortcut')));
});

test('Database Data Editor and Viewer stages page, placement, history and new-grid defaults', async () => {
  const keys = ['rocketbrain.database.dataEditor.pageSize',
    'rocketbrain.database.dataEditor.inEditorPagingByDefault',
    'rocketbrain.database.dataEditor.paginationPosition',
    'rocketbrain.database.dataEditor.filterHistorySize',
    'rocketbrain.database.dataEditor.localFilterByDefault',
    'rocketbrain.database.dataEditor.sortViaOrderBy'];
  const defaults = [200, false, 'gridBottom', 20, false, true];
  const values = new Map(keys.map((key, index) => [key, defaults[index]]));
  const writes = [];
  const configurationService = {
    keys: () => ({ default: keys }),
    inspect: key => ({ defaultValue: defaults[keys.indexOf(key)], userValue: values.get(key) }),
    async updateValue(key, next, target) { writes.push([key, next, target]); values.set(key, next); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  assert.equal(field('Page size').value, '200');
  assert.equal(field('Enable paging in in-editor results by default').checked, false);
  field('Page size').value = '50'; field('Page size').listeners.get('change')();
  field('Enable paging in in-editor results by default').checked = true;
  field('Enable paging in in-editor results by default').listeners.get('change')();
  field('Position of the grid pagination control').value = 'toolbar';
  field('Position of the grid pagination control').listeners.get('change')();
  field('Filter history size').value = '2'; field('Filter history size').listeners.get('input')();
  field('Enable local filter by default').checked = true;
  field('Enable local filter by default').listeners.get('change')();
  field('Sort via ORDER BY').checked = false; field('Sort via ORDER BY').listeners.get('change')();
  button('Cancel').click(); assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  field('Filter history size').value = '1.5'; field('Filter history size').listeners.get('input')();
  button('Apply').click(); await flush(); assert.deepEqual(writes, []);
  field('Page size').value = '50'; field('Page size').listeners.get('change')();
  field('Enable paging in in-editor results by default').checked = true;
  field('Enable paging in in-editor results by default').listeners.get('change')();
  field('Position of the grid pagination control').value = 'toolbar';
  field('Position of the grid pagination control').listeners.get('change')();
  field('Filter history size').value = '2'; field('Filter history size').listeners.get('input')();
  field('Enable local filter by default').checked = true;
  field('Enable local filter by default').listeners.get('change')();
  field('Sort via ORDER BY').checked = false; field('Sort via ORDER BY').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [
    ['rocketbrain.database.dataEditor.filterHistorySize', 2, 2],
    ['rocketbrain.database.dataEditor.pageSize', 50, 2],
    ['rocketbrain.database.dataEditor.inEditorPagingByDefault', true, 2],
    ['rocketbrain.database.dataEditor.paginationPosition', 'toolbar', 2],
    ['rocketbrain.database.dataEditor.localFilterByDefault', true, 2],
    ['rocketbrain.database.dataEditor.sortViaOrderBy', false, 2]
  ]);
  assert.equal(field('Page size').value, '50');
  assert.equal(field('Enable paging in in-editor results by default').checked, true);
  assert.equal(field('Position of the grid pagination control').value, 'toolbar');
  assert.equal(field('Filter history size').value, '2');
  assert.equal(field('Enable local filter by default').checked, true);
  assert.equal(field('Sort via ORDER BY').checked, false);
  button('OK').click(); await flush(); assert.equal(dialog(), undefined);
});

test('DataGrip quick actions Settings stages visibility and toolbar customization with Apply and Cancel', async () => {
  const keys = [
    'rocketbrain.database.dataEditor.showQuickActionsPopupToolbar',
    'rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar',
    'rocketbrain.database.dataEditor.quickActionRelatedRows',
    'rocketbrain.database.dataEditor.quickActionOpenUrl',
    'rocketbrain.database.dataEditor.quickActionOpenFile'
  ];
  const writes = [], values = new Map(keys.map(key => [key, true]));
  const configurationService = {
    keys: () => ({ default: keys }),
    inspect: key => ({ defaultValue: true, userValue: values.get(key) }),
    async updateValue(key, next, target) { writes.push([key, next, target]); values.set(key, next); }
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  field('Show the quick actions popup toolbar for cells').checked = false;
  field('Show the quick actions popup toolbar for cells').listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  assert.equal(field('Show the quick actions popup toolbar for cells').checked, true);
  field('Enable customization of the quick actions popup toolbar').checked = false;
  field('Enable customization of the quick actions popup toolbar').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[keys[1], false, 2]]);
  button('OK').click(); await flush();
  const quick = { page: 'menus-toolbars', actionGroup: 'Quick Actions Popup Toolbar' };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', quick);
  let tree = actionTree(dialog);
  assert.equal(tree.selected(), 'Quick Actions Popup Toolbar');
  assert.deepEqual(tree.level(2), ['Load Full Cell', 'Related Rows', 'Open URL', 'Open File URI']);
  tree.pick('Quick Actions Popup Toolbar', 'Open File URI'); button('Remove').click();
  assert.equal(tree.locate(['Quick Actions Popup Toolbar', 'Open File URI']), undefined);
  button('Cancel').click();
  assert.deepEqual(writes, [[keys[1], false, 2]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', quick);
  tree = actionTree(dialog);
  assert.ok(tree.locate(['Quick Actions Popup Toolbar', 'Open File URI']), 'Cancel leaves the action in place');
  tree.pick('Quick Actions Popup Toolbar', 'Open File URI'); button('Remove').click();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[keys[1], false, 2], [keys[4], false, 2]]);
  tree.pick('Quick Actions Popup Toolbar'); button('Add…').click(); tree.choose('Open File URI').click();
  assert.ok(tree.locate(['Quick Actions Popup Toolbar', 'Open File URI']));
  button('Apply').click(); await flush();
  assert.deepEqual(writes.at(-1), [keys[4], true, 2]);
});

test('DataGrip Output and Results stages output timestamps at the nested Settings route', async () => {
  const key = 'rocketbrain.database.showTimestampForQueryOutput', writes = [];
  let value = false;
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: false, userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const field = () => find(element => element.attributes.get('aria-label') === 'Show timestamp for query output');
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.ok(find(element => element.attributes.get('aria-label') ===
    'Database > Query Execution > Output and Results'));
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, true, 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, true, 'the stored user setting is read again');
  button('Cancel').click();
});

test('DataGrip Output and Results stages internal Services session visibility', async () => {
  const key = 'rocketbrain.database.showInternalSessionsInServices', writes = [];
  let value = false;
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: false, userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const field = () => find(element => element.attributes.get('aria-label') ===
    'Show internal sessions in the Services tool window');
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.ok(find(element => element.attributes.get('aria-label') ===
    'Database > Query Execution > Output and Results'));
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, true, 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, true);
  button('Cancel').click();
});

test('DataGrip Output auto-open choice applies and reopens while Cancel keeps the stored policy', async () => {
  const key = 'rocketbrain.database.openToolWindowAfterQueryExecution', writes = [];
  let value = 'allOutput';
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: 'allOutput', userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const field = () => find(element => element.attributes.get('aria-label') === 'Open tool window after query execution:');
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.deepEqual(field().children.map(option => option.textContent), [
    'All output', 'Query output, errors, and result sets', 'Errors and result sets', 'Result sets', 'Never'
  ]);
  field().value = 'never'; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().value, 'allOutput');
  field().value = 'resultSets'; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'resultSets', 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().value, 'resultSets');
  button('Cancel').click();
});

test('DataGrip selected-file Output policy cancels, applies, and survives a fresh workbench', async () => {
  const key = 'rocketbrain.database.activateOutputOnlyForSelectedFile', writes = [];
  let value = true;
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: true, userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const open = async workbench => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
    const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const items = descendants(dialog);
    return {
      field: items.find(element => element.attributes.get('aria-label') ===
        'Activate the output pane only for the selected file'),
      button: label => items.find(element => element.tag === 'button' && element.textContent === label),
    };
  };
  const first = createWorkbench('datagrip', false, 1, [], { configurationService });
  let form = await open(first);
  assert.equal(form.field.checked, true);
  form.field.checked = false; form.field.listeners.get('change')();
  form.button('Cancel').click();
  assert.deepEqual(writes, []);
  form = await open(first);
  assert.equal(form.field.checked, true);
  form.field.checked = false; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, false, 2]]);
  form.button('OK').click(); await flush();
  const restarted = createWorkbench('datagrip', false, 1, [], { configurationService });
  form = await open(restarted);
  assert.equal(form.field.checked, false);
  form.button('Cancel').click();
});

test('DataGrip Show results in moves the live result view between Services and Database Output', async () => {
  const key = 'rocketbrain.database.showResultsIn', writes = [];
  let value = 'databaseOutput';
  let changed;
  const configurationService = {
    keys: () => ({ default: [key] }),
    getValue: requested => requested === key ? value : undefined,
    inspect: () => ({ defaultValue: 'databaseOutput', userValue: value }),
    onDidChangeConfiguration(listener) { changed = listener; return { dispose() {} }; },
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const output = 'workbench.view.extension.rocketbrain-query-panel';
  const services = 'workbench.view.extension.rocketbrain-db-services-panel';
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const open = async workbench => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
    const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const elements = descendants(dialog);
    return {
      field: elements.find(element => element.attributes.get('aria-label') === 'Show results in:'),
      button: label => elements.find(element => element.tag === 'button' && element.textContent === label),
    };
  };
  const first = createWorkbench('datagrip', false, 1, [], { configurationService });
  await flush();
  assert.equal(first.viewContainers.get('rocketbrain.results'), output);
  let form = await open(first);
  assert.deepEqual(form.field.children.map(option => option.value), ['editor', 'services', 'databaseOutput']);
  assert.equal(form.field.children[0].disabled, false, 'the Editor location is selectable when the extension is active');
  assert.equal(form.field.value, 'databaseOutput');
  form.field.value = 'services'; form.field.listeners.get('change')();
  form.button('Cancel').click();
  assert.deepEqual(writes, []);
  assert.equal(first.viewContainers.get('rocketbrain.results'), output);
  form = await open(first);
  form.field.value = 'services'; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'services', 2]]);
  assert.equal(first.viewContainers.get('rocketbrain.results'), services);
  assert.ok(first.moveCalls.some(call => call[0] === 'view-container' && call[1] === 'rocketbrain.results' && call[2] === services));
  await first.openView('rocketbrain.results');
  assert.equal(first.visible.get(1), services, 'reopening the result tabs reveals Services');
  assert.equal(await first.commands.executeCommand('rocketbrain.desktop.placeQueryResults', 'editor'), true);
  assert.equal(first.viewContainers.get('rocketbrain.results'), output,
    'Editor leaves the Database Output log accessible in its tool window');
  form.button('OK').click(); await flush();

  const restarted = createWorkbench('datagrip', false, 1, [], { configurationService });
  await flush();
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), services,
    'startup reads the saved setting and moves the registered result view');
  restarted.button('Database Output').click(); await flush();
  assert.equal(restarted.visible.get(1), services);
  assert.equal(restarted.visible.get(1) === output, false,
    'the Database Output tool button does not open an empty output container');
  form = await open(restarted);
  assert.equal(form.field.value, 'services');
  form.field.value = 'databaseOutput'; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), output);
  await restarted.openView('rocketbrain.results');
  assert.equal(restarted.visible.get(1), output, 'reopening the result tabs reveals Database Output');
  assert.deepEqual(writes.at(-1), [key, 'databaseOutput', 2]);
  form.button('OK').click(); await flush();
  value = 'services'; changed({ affectsConfiguration: changedKey => changedKey === key });
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), services,
    'changing the setting outside the Rocketbrain dialog relocates the live view');
  value = 'editor'; changed({ affectsConfiguration: changedKey => changedKey === key });
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), output,
    'Editor renders in its SQL view zone while the Output view stays in Database Output');
  value = 'databaseOutput';
  const editorSettings = createWorkbench('datagrip', false, 1, [], {
    configurationService, externalCommands: { 'rocketbrain.results.canChangeLocation': () => true } });
  form = await open(editorSettings);
  form.field.value = 'editor'; form.field.listeners.get('change')();
  form.button('Cancel').click();
  assert.equal(value, 'databaseOutput', 'Cancel does not enable Editor results');
  form = await open(editorSettings);
  form.field.value = 'editor'; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.equal(value, 'editor');
  assert.deepEqual(writes.at(-1), [key, 'editor', 2]);
  form.button('OK').click(); await flush();
  const editorRestarted = createWorkbench('datagrip', false, 1, [], { configurationService });
  form = await open(editorRestarted);
  assert.equal(form.field.value, 'editor', 'saved Editor location reopens after restart');
  form.button('Cancel').click();
});

test('Editor results reserve a view zone below SQL and keep one overlay through reanchoring', async () => {
  const placements = [], messages = [], zoneMap = new Map();
  let modelContentChanged;
  const auxiliaryWindow = { vscodeWindowId: 7 };
  const auxiliaryDocument = { defaultView: auxiliaryWindow,
    createElement: () => ({ style: {}, ownerDocument: auxiliaryDocument }) };
  let editorDom = { id: 'sql-editor', ownerDocument: auxiliaryDocument };
  const model = { uri: { toString: () => 'file:///query.sql' }, getLanguageId: () => 'sql',
    getLineCount: () => 8, onDidChangeContent(listener) { modelContentChanged = listener; return { dispose() {} }; } };
  const editor = { getModel: () => model, getDomNode: () => editorDom,
    changeViewZones(callback) { callback({ addZone(zone) { zoneMap.set('zone-1', zone); return 'zone-1'; },
      removeZone(id) { zoneMap.delete(id); }, layoutZone() {} }); },
    onDidChangeModel() { return { dispose() {} }; } };
  const overlay = { container: { style: {} }, claim(_owner, targetWindow) { placements.push(['claim', targetWindow]); },
    setAnchorElement(node, clip) { placements.push(['anchor', node, clip]); },
    onMessage() { return { dispose() {} }; },
    setHtml(html) { placements.push(['html', html]); },
    postMessage(message) { messages.push(message); return Promise.resolve(true); },
    focus() { placements.push('focus'); }, release() {}, dispose() {} };
  const webviewService = { createWebviewOverlay() { placements.push('create'); return overlay; } };
  const configurationService = { keys: () => ({ default: [] }), getValue: key =>
    key === 'rocketbrain.database.showResultsIn' ? 'editor' : undefined,
    inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeTextEditorControl: editor, webviewService, configurationService });
  const open = afterLineNumber => workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
    uri: 'file:///query.sql', afterLineNumber, extensionRoot: 'file:///extension', token: 'a'.repeat(64)
  });
  assert.equal(await open(3) && zoneMap.get('zone-1').afterLineNumber, 3);
  assert.equal(placements.find(item => Array.isArray(item) && item[0] === 'claim')[1], auxiliaryWindow,
    'the overlay is claimed in the SQL editor window, not the main workbench window');
  assert.equal(zoneMap.get('zone-1').domNode.ownerDocument, auxiliaryDocument);
  assert.equal(placements.filter(item => item === 'create').length, 1);
  assert.ok((await open(5)).script.includes('/extension/dist/results.js'));
  assert.equal(zoneMap.get('zone-1').afterLineNumber, 5);
  assert.equal(placements.filter(item => item === 'create').length, 1, 'the webview is not recreated for a second query');
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', '<html>grid</html>');
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.postMessage', { type: 'results' });
  assert.equal(placements.find(item => Array.isArray(item) && item[0] === 'html')[1], '<html>grid</html>');
  assert.deepEqual(messages, [{ type: 'results' }]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
    uri: 'file:///other.sql', afterLineNumber: 1, extensionRoot: 'file:///extension', token: 'a'.repeat(64) }), false);
  modelContentChanged({ changes: [{ range: { startLineNumber: 1, endLineNumber: 1 }, text: '\n' }] });
  assert.equal(zoneMap.get('zone-1').afterLineNumber, 6,
    'edits above the query move its result zone without destroying the editable grid');
  editorDom = { id: 'moved-editor', ownerDocument: { defaultView: { vscodeWindowId: 1 } } };
  assert.equal(await open(5), false, 'cross-window reparenting cannot destroy a retained draft');
  assert.equal(zoneMap.get('zone-1').afterLineNumber, 6);
});

test('Editor results stack independent grids beneath two SQL statements and retain each overlay', async () => {
  const zoneMap = new Map(), overlays = [], contentListeners = new Set();
  let nextZone = 0;
  const editorWindow = { vscodeWindowId: 9 };
  const editorDocument = { defaultView: editorWindow,
    createElement: () => ({ style: {}, ownerDocument: editorDocument }) };
  let editorDom = { ownerDocument: editorDocument };
  const model = { uri: { toString: () => 'file:///stack.sql' }, getLanguageId: () => 'sql',
    getLineCount: () => 12, onDidChangeContent(listener) { contentListeners.add(listener);
      return { dispose() { contentListeners.delete(listener); } }; } };
  const editor = { getModel: () => model, getDomNode: () => editorDom,
    changeViewZones(callback) { callback({ addZone(zone) { const id = `zone-${++nextZone}`;
      zoneMap.set(id, zone); return id; }, removeZone(id) { zoneMap.delete(id); }, layoutZone() {} }); },
    onDidChangeModel() { return { dispose() {} }; } };
  const webviewService = { createWebviewOverlay() {
    const overlay = { container: { style: {} }, messages: [], claimedWindow: null, anchor: null,
      claim(_owner, targetWindow) { this.claimedWindow = targetWindow; },
      setAnchorElement(node) { this.anchor = node; },
      onMessage() { return { dispose() {} }; }, setHtml(html) { this.html = html; },
      postMessage(message) { this.messages.push(message); return Promise.resolve(true); },
      focus() {}, release() {}, dispose() { this.disposed = true; } };
    overlays.push(overlay); return overlay;
  } };
  const configurationService = { keys: () => ({ default: [] }), getValue: key =>
    key === 'rocketbrain.database.showResultsIn' ? 'editor' : undefined,
    inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeTextEditorControl: editor, webviewService, configurationService });
  const open = (resultId, afterLineNumber) => workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
    resultId, uri: 'file:///stack.sql', afterLineNumber,
    extensionRoot: 'file:///extension', token: 'b'.repeat(64) });
  assert.ok(await open(1, 2));
  assert.ok(await open(2, 6));
  assert.deepEqual([...zoneMap.values()].map(zone => zone.afterLineNumber), [2, 6]);
  assert.equal(overlays.length, 2);
  assert.ok(overlays.every(overlay => overlay.claimedWindow === editorWindow));
  assert.notEqual(overlays[0].anchor, overlays[1].anchor);
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', { resultId: 1, html: 'first grid' });
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', { resultId: 2, html: 'second grid' });
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.postMessage', { resultId: 2, message: { type: 'results', id: 2 } });
  assert.deepEqual(overlays.map(overlay => overlay.html), ['first grid', 'second grid']);
  assert.deepEqual(overlays.map(overlay => overlay.messages), [[], [{ type: 'results', id: 2 }]]);
  for (const listener of [...contentListeners]) listener({ changes: [{
    range: { startLineNumber: 1, endLineNumber: 1 }, text: '\n' }] });
  assert.deepEqual([...zoneMap.values()].map(zone => zone.afterLineNumber), [3, 7],
    'edits above both statements retain their separate grid positions');
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.hide', 1);
  assert.equal(zoneMap.size, 1);
  assert.equal(overlays[0].container.style.display, 'none');
  assert.equal(overlays[1].container.style.display, '');
  assert.ok(await open(1, 3));
  assert.equal(overlays.length, 2, 'reopening one result retains its original webview and draft state');
  editorDom = { ownerDocument: { defaultView: { vscodeWindowId: 10 } } };
  assert.equal(await open(3, 9), false, 'a second window cannot reparent the retained grids');
  assert.equal(zoneMap.size, 2);
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.dispose', 1);
  assert.equal(overlays[0].disposed, true);
  assert.equal(overlays[1].disposed, undefined);
  assert.equal(zoneMap.size, 1);
});

test('IntelliJ Run Anything opens a focused central popup and dispatches only a selected debug configuration', async () => {
  const executed = [];
  let workbench;
  const catalog = { sessionId: 'run-session', defaultDirectory: '/workspace/demo', directories: [
    { label: 'demo', description: 'Project', detail: '/workspace/demo', contextRoot: '/workspace/demo' },
  ], rows: [
    { id: 'run', kind: 'configuration', label: 'Run fixture', description: 'demo.Main', detail: '' },
    { id: 'task', kind: 'task', label: 'mvn compile', description: 'demo', detail: '/workspace/demo' },
  ] };
  const externalCommands = {
    'rocketbrain.java.workbench.runAnything': () => workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'),
    'rocketbrain.java.workbench.runAnythingCatalog': () => catalog,
    'rocketbrain.java.workbench.runAnythingExecute': request => executed.push(request),
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-run-anything-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const key = (value, options = {}) => dialog().listeners.get('keydown')({ key: value,
    shiftKey: false, altKey: false, preventDefault() {}, stopPropagation() {}, ...options });
  await workbench.commands.executeCommand('rocketbrain.java.workbench.runAnything'); await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Run Anything');
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(workbench.activeElement, find(element => element.attributes.get('aria-label') === 'Run Anything query'));
  assert.equal(find(element => element.attributes.get('aria-label') === 'Choose working directory').textContent, 'demo ▾');
  assert.ok(find(element => element.tag === 'strong' && element.textContent === 'Run fixture'));
  assert.ok(workbench.events.some(event => event[0] === 'activate' &&
    event[1] === 'onCommand:rocketbrain.java.workbench.runAnything'));
  key('ArrowDown'); key('Enter', { shiftKey: true }); await flush();
  assert.equal(executed.length, 0, 'a task is not a debug configuration');
  assert.ok(dialog(), 'invalid debug selection leaves the popup open');
  key('ArrowUp'); key('Enter', { shiftKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed)), [{ sessionId: 'run-session', rowId: 'run', debug: true,
    currentFileDirectory: false }]);
  assert.equal(dialog(), undefined);
});

test('Run Anything honors Shift and Alt when a suggestion is clicked', async () => {
  const executed = [];
  const catalog = { sessionId: 'mouse-selection', defaultDirectory: '/workspace/demo', directories: [], rows: [
    { id: 'run', kind: 'configuration', label: 'Run fixture', description: '', detail: '' },
    { id: 'http', kind: 'http', label: 'Send fixture', description: '', detail: '' },
    { id: 'task', kind: 'task', label: 'mvn test', description: '', detail: '' },
  ] };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => catalog,
    'rocketbrain.java.workbench.runAnythingExecute': request => executed.push(request),
  } });
  const popup = () => workbench.root.querySelector('.rb-run-anything-backdrop');
  const rows = () => popup().children[0].children.find(element => element.className === 'rb-run-anything-results').children;
  const click = (index, modifiers) => rows()[index].listeners.get('click')({ shiftKey: false, altKey: false, ...modifiers });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  click(2, { shiftKey: true }); await flush();
  assert.equal(executed.length, 0, 'Shift on a task must not silently run it');
  assert.ok(popup(), 'unsupported Shift selection keeps the popup open');
  click(0, { shiftKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed[0])), { sessionId: 'mouse-selection', rowId: 'run',
    debug: true, currentFileDirectory: false });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  click(1, { shiftKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed[1])), { sessionId: 'mouse-selection', rowId: 'http',
    debug: true, currentFileDirectory: false });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  click(2, { altKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed[2])), { sessionId: 'mouse-selection', rowId: 'task',
    debug: false, currentFileDirectory: true });
});

test('IntelliJ Run Anything keeps the query through directory choice and cancels without execution', async () => {
  const executed = [], opened = [];
  const recent = { folderUri: { fsPath: '/workspace/recent', path: '/workspace/recent',
    toString: () => 'file:///workspace/recent' }, label: 'Recent project' };
  const catalog = { sessionId: 'run-session', defaultDirectory: '/workspace/demo', directories: [
    { label: 'demo', description: 'Project', detail: '/workspace/demo', contextRoot: '/workspace/demo' },
    { label: 'other', description: 'Workspace', detail: '/workspace/other', contextRoot: '/workspace/other' },
  ], rows: [] };
  const workbench = createWorkbench('intellij', false, 1, [], { recentProjects: [recent], externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => catalog,
    'rocketbrain.java.workbench.runAnythingExecute': request => executed.push(request),
    'rocketbrain.java.openProject': request => opened.push(request),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-run-anything-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const key = (value, options = {}) => dialog().listeners.get('keydown')({ key: value,
    shiftKey: false, altKey: false, preventDefault() {}, stopPropagation() {}, ...options });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Run Anything query');
  input.value = 'echo fixture'; input.listeners.get('input')();
  find(element => element.attributes.get('aria-label') === 'Choose working directory').click();
  assert.ok(find(element => element.tag === 'strong' && element.textContent === 'other'));
  key('ArrowDown'); key('Enter');
  assert.equal(input.value, 'echo fixture');
  key('Escape');
  assert.equal(dialog(), undefined);
  assert.equal(executed.length, 0, 'Escape never dispatches the terminal command');
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const secondInput = find(element => element.attributes.get('aria-label') === 'Run Anything query');
  secondInput.value = 'echo fixture'; secondInput.listeners.get('input')();
  find(element => element.attributes.get('aria-label') === 'Choose working directory').click();
  key('ArrowDown'); key('Enter'); key('Enter', { altKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed)), [{ sessionId: 'run-session', commandLine: 'echo fixture', debug: false,
    currentFileDirectory: true, selectedDirectory: '/workspace/other' }]);
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const thirdInput = find(element => element.attributes.get('aria-label') === 'Run Anything query');
  thirdInput.value = 'open'; thirdInput.listeners.get('input')();
  assert.ok(find(element => element.tag === 'strong' && element.textContent === 'Recent project'));
  key('Enter'); await flush();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].uri, recent.folderUri);
});

test('Run Anything opens the selected remote recent workspace with its authority', async () => {
  const uri = { fsPath: 'C:\\Projects\\Remote.code-workspace', path: '/C:/Projects/Remote.code-workspace',
    toString: () => 'file:///C:/Projects/Remote.code-workspace' };
  const workbench = createWorkbench('intellij', false, 1, [], { recentProjects: [
    { workspace: { configPath: uri }, remoteAuthority: 'ssh-remote+host', label: 'Remote workspace' }
  ], externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'remote', directories: [], rows: [] }),
    'rocketbrain.searchEverywhere.closeSession': () => {},
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const popup = workbench.root.querySelector('.rb-run-anything-backdrop');
  const input = popup.children[0].children.find(element => element.attributes.get('aria-label') === 'Run Anything query');
  input.value = 'open'; input.listeners.get('input')();
  popup.children[0].listeners.get('keydown')({ key: 'Enter', shiftKey: false, altKey: false,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  const opened = workbench.events.find(event => event[0] === 'open-window');
  assert.equal(opened?.[1]?.[0]?.workspaceUri, uri);
  assert.deepEqual(JSON.parse(JSON.stringify(opened?.[2])), { remoteAuthority: 'ssh-remote+host' });
  assert.equal(workbench.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.openRecent'), false);
});

test('IntelliJ Run Anything completes a suggestion with Space and lists IDE commands from question mark', async () => {
  const selected = [], actions = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'completion', directories: [],
      rows: [{ id: 'compile', kind: 'task', label: 'mvn compile', description: 'demo', detail: '' }] }),
    'rocketbrain.java.workbench.runAnythingExecute': request => selected.push(request),
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [
      { id: `${request.revision}:0`, type: 'action', label: 'Build Project', description: 'Build' },
    ] }),
    'rocketbrain.searchEverywhere.openResult': request => actions.push(request),
    'rocketbrain.searchEverywhere.closeSession': () => {},
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-run-anything-backdrop')?.children[0];
  const input = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Run Anything query');
  const key = value => dialog().listeners.get('keydown')({ key: value, shiftKey: false, altKey: false,
    preventDefault() {}, stopPropagation() {} });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  input().value = 'mvn'; input().listeners.get('input')(); key(' ');
  assert.equal(input().value, 'mvn compile ');
  key('Enter'); await flush();
  assert.equal(selected.length, 1);
  assert.equal(selected[0].rowId, 'compile');
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  input().value = '?'; input().listeners.get('input')(); await flush(); await flush();
  assert.ok(descendants(dialog()).some(element => element.tag === 'strong' && element.textContent === 'Build Project'));
  key('Enter'); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].id, '1:0');
});

test('Run Anything command actions release the popup before opening Settings and keep the action session until dispatch', async () => {
  const sequence = [];
  let workbench;
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'action-session', directories: [], rows: [] }),
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [
      { id: `${request.revision}:0`, type: 'action', label: 'Settings', description: 'IDE' },
    ] }),
    'rocketbrain.searchEverywhere.openResult': async () => {
      sequence.push('dispatch');
      assert.equal(workbench.root.querySelector('.rb-run-anything-backdrop'), undefined);
      await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
      assert.ok(workbench.root.querySelector('.rb-settings-backdrop'), 'the selected native Settings dialog opens');
    },
    'rocketbrain.searchEverywhere.closeSession': () => sequence.push('close-session'),
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const popup = workbench.root.querySelector('.rb-run-anything-backdrop');
  const input = popup.children[0].children.find(element => element.attributes.get('aria-label') === 'Run Anything query');
  input.value = '?settings'; input.listeners.get('input')(); await flush(); await flush();
  popup.children[0].listeners.get('keydown')({ key: 'Enter', shiftKey: false, altKey: false,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.deepEqual(sequence, ['dispatch', 'close-session']);
});

test('Search Everywhere header and Navigate entry open one central popup with tabs, scope, filters and Find transfer', async () => {
  const queries = [], opened = [], closed = [];
  let workbench;
  const externalCommands = {
    'rocketbrain.searchEverywhere': () => workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'),
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request);
      return { revision: request.revision, recent: !request.query,
        items: [{ id: `${request.revision}:0`, type: 'file', label: request.query ? 'Main.java' : 'Recent.java',
          description: 'src/Main.java', preview: '', external: false }] };
    },
    'rocketbrain.searchEverywhere.openResult': request => { opened.push(request); },
    'rocketbrain.searchEverywhere.closeSession': sessionId => { closed.push(sessionId); },
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const keyboard = (key, other = {}) => dialog().listeners.get('keydown')({ key, ctrlKey: false, altKey: false,
    shiftKey: false, preventDefault() {}, stopPropagation() {}, ...other });
  assert.ok(workbench.menus.some(row => row.id === 'go' && row.item.command?.id === 'rocketbrain.searchEverywhere'));
  assert.ok(workbench.menuRegistry.getMenuItems('main').some(item => item.submenu === 'go' &&
    item.title?.value === 'Navigate' && item.title?.original === 'Go'));
  workbench.button('Search Everywhere').click(); await flush(); await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(find(element => element.tag === 'input' && element.attributes.get('aria-label') === 'Search Everywhere query'), workbench.activeElement);
  assert.ok(find(element => element.className === 'rb-search-result-name' && element.textContent === 'Recent.java'));
  assert.ok(button('All') && button('Classes') && button('Files') && button('Symbols') && button('Actions') && button('Text'));
  assert.equal(button('Git'), undefined);
  keyboard('Tab'); await flush();
  assert.equal(button('Classes').attributes.get('aria-selected'), 'true');
  keyboard('n', { altKey: true }); await flush();
  assert.equal(find(element => element.tag === 'input' && element.type === 'checkbox').checked, true);
  keyboard('Shift'); keyboard('Shift'); await flush();
  assert.equal(find(element => element.tag === 'input' && element.type === 'checkbox').checked, false);
  keyboard('n', { altKey: true }); await flush();
  assert.equal(find(element => element.tag === 'input' && element.type === 'checkbox').checked, true);
  button('Files').click(); await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'Main'; input.listeners.get('input')();
  button('Files').click(); await flush();
  assert.equal(queries.at(-1).tab, 'files');
  assert.equal(queries.at(-1).scope, 'all');
  button('Filter').click();
  assert.ok(find(element => element.textContent === 'File types'));
  button('Actions').click(); await flush();
  assert.equal(find(element => element.attributes.get('aria-label') === 'Open in Find Tool Window').disabled, true);
  button('Files').click(); await flush();
  keyboard('Enter'); await flush();
  assert.equal(opened.length, 1);
  assert.equal(dialog(), undefined);
  assert.equal(closed.length, 1);

  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'files' });
  await flush();
  const again = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  again.value = 'needle'; again.listeners.get('input')();
  button('Files').click(); await flush();
  button('Open in Find').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.desktop.findWindow.show' && event[2]?.text === 'needle'));
});

test('Search Everywhere Text filter exposes case, word and regex controls to its collector', async () => {
  const queries = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => { queries.push(request);
      return { revision: request.revision, items: [] }; },
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await flush();
  button('Text').click(); await flush();
  button('Filter').click();
  for (const label of ['Match case', 'Whole words', 'Regular expression']) {
    const checkbox = find(element => element.tag === 'input' && element.attributes.get('aria-label') === label);
    assert.ok(checkbox);
    checkbox.checked = true; checkbox.listeners.get('change')(); await flush();
  }
  for (const key of ['matchCase', 'wholeWords', 'regex']) assert.equal(queries.at(-1).textOptions[key], true);
  button('Files').click(); await flush(); button('Text').click(); await flush();
  for (const key of ['matchCase', 'wholeWords', 'regex']) assert.equal(queries.at(-1).textOptions[key], true);
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'n\\w+dle'; input.listeners.get('input')(); button('Text').click(); await flush();
  button('Open in Find').click(); await flush();
  const findCommand = workbench.events.find(event => event[1] === 'rocketbrain.desktop.findWindow.show');
  assert.equal(findCommand[2].text, 'n\\w+dle');
  assert.deepEqual([findCommand[2].regex, findCommand[2].matchCase, findCommand[2].words], [true, true, true]);
});

test('DataGrip Search Everywhere filters current database kinds without claiming All Places', async () => {
  const queries = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request); return { revision: request.revision, items: [], databaseScope: 'sakila' };
    },
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await flush();
  const scope = find(element => element.tag === 'input' && element.type === 'checkbox');
  scope.checked = true; scope.listeners.get('change')(); await flush();
  button('Database').click(); await flush();
  assert.equal(scope.parentElement.hidden, true, 'All Places is a file scope, not a database scope');
  assert.equal(scope.checked, false);
  assert.equal(find(element => element.attributes.get('aria-label') === 'Database search scope').textContent,
    'Current schema: sakila (this connection)');
  assert.equal(button('Open in Find').disabled, true,
    'the file Find handoff must not pretend to display database objects');
  button('Filter').click();
  assert.ok(find(element => element.textContent === 'Database object types'));
  const views = find(element => element.tag === 'label' && element.children.some(child => child.textContent === 'Views'));
  assert.ok(views);
  const checkbox = views.children.find(child => child.tag === 'input');
  checkbox.checked = false; checkbox.listeners.get('change')(); await flush();
  assert.equal(queries.at(-1).tab, 'database');
  assert.equal(queries.at(-1).scope, 'project');
  assert.equal(queries.at(-1).databaseKinds.includes('view'), false);
  assert.equal(queries.at(-1).databaseKinds.includes('table'), true);
  button('All').click(); await flush();
  assert.equal(scope.parentElement.hidden, false);
  assert.equal(scope.checked, true, 'the prior non-project selection returns outside the database tab');
  assert.equal(queries.at(-1).scope, 'all');
  assert.equal(queries.at(-1).databaseKinds, undefined);
});

test('DataGrip Database search selects only listed schemas on one connection and restores current scope', async () => {
  const queries = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request); return { revision: request.revision, items: [], databaseScope: 'inventory' };
    },
    'rocketbrain.searchEverywhere.databaseSchemas': () => ({ revision: 5, dialect: 'mysql',
      current: 'inventory', schemas: ['inventory', 'reporting'], limited: false }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'database' });
  await flush();
  const scopeButton = find(element => element.attributes.get('aria-label') === 'Database search scope');
  assert.equal(scopeButton.textContent, 'Current schema: inventory (this connection)');
  scopeButton.click(); await flush();
  const reporting = find(element => element.tag === 'label' && element.children.some(child => child.textContent === 'reporting'));
  assert.ok(reporting);
  const reportingCheck = reporting.children.find(child => child.tag === 'input');
  reportingCheck.checked = true; reportingCheck.listeners.get('change')();
  button('Apply schemas').click(); await flush();
  assert.deepEqual(Array.from(queries.at(-1).databaseSchemas), ['inventory', 'reporting']);
  assert.equal(queries.at(-1).databaseScopeRevision, 5);
  assert.equal(scopeButton.textContent, 'Schemas: inventory, reporting (this connection)');
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = '/tables film'; input.listeners.get('input')();
  button('Database').click(); await flush();
  assert.equal(queries.at(-1).query, '/tables film');
  assert.deepEqual(Array.from(queries.at(-1).databaseSchemas), ['inventory', 'reporting']);
  const footer = find(element => element.className === 'rb-search-footer');
  assert.match(footer.textContent, /inventory, reporting on this connection/);
  scopeButton.click(); await flush();
  button('Current schema only: inventory').click(); await flush();
  assert.equal(queries.at(-1).databaseSchemas, undefined);
  assert.equal(scopeButton.textContent, 'Current schema: inventory (this connection)');
});

test('DataGrip Database scope ignores a schema list returned after the popup changes tabs', async () => {
  let releaseList;
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [], databaseScope: 'inventory' }),
    'rocketbrain.searchEverywhere.databaseSchemas': () => new Promise(resolve => { releaseList = resolve; }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'database' });
  await flush();
  find(element => element.attributes.get('aria-label') === 'Database search scope').click(); await flush();
  button('Files').click();
  releaseList({ revision: 2, dialect: 'mysql', current: 'inventory', schemas: ['inventory', 'reporting'], limited: false });
  await flush();
  assert.equal(find(element => element.className.includes('rb-search-schema-panel')).hidden, true);
  assert.equal(find(element => element.textContent === 'reporting'), undefined);
});

test('Search Everywhere Text handoff preserves file types and starts a scoped Find search', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [] }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'text' });
  await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'order'; input.listeners.get('input')(); button('Text').click(); await flush();
  button('Filter').click();
  for (const label of ['Java', 'Kotlin', 'Other']) {
    const option = find(element => element.tag === 'label' && element.children.some(child => child.textContent === label));
    assert.ok(option, label);
    const checkbox = option.children.find(child => child.tag === 'input');
    checkbox.checked = false; checkbox.listeners.get('change')(); await flush();
  }
  const sqlOption = find(element => element.tag === 'label' && element.children.some(child => child.textContent === 'SQL'));
  const sqlCheckbox = sqlOption.children.find(child => child.tag === 'input');
  sqlCheckbox.checked = false; sqlCheckbox.listeners.get('change')(); await flush();
  assert.equal(button('Open in Find').disabled, true);
  sqlCheckbox.checked = true; sqlCheckbox.listeners.get('change')(); await flush();
  assert.equal(button('Open in Find').disabled, false);
  button('Open in Find').click(); await flush();
  const findCommand = workbench.events.find(event => event[1] === 'rocketbrain.desktop.findWindow.show');
  assert.deepEqual(JSON.parse(JSON.stringify(findCommand[2])), { text: 'order', matchCase: false, words: false, regex: false, mask: '*.sql' });
});

test('Search Everywhere discards late results and Escape closes the popup session', async () => {
  let workbench, releaseOld;
  const closed = [];
  const externalCommands = {
    'rocketbrain.searchEverywhere.collect': request => request.query === 'old'
      ? new Promise(resolve => { releaseOld = () => resolve({ revision: request.revision,
        items: [{ id: `${request.revision}:0`, type: 'file', label: 'Old.java', description: 'src/Old.java' }] }); })
      : { revision: request.revision, items: [{ id: `${request.revision}:0`, type: 'file',
        label: 'New.java', description: 'src/New.java' }] },
    'rocketbrain.searchEverywhere.closeSession': id => closed.push(id),
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'old'; input.listeners.get('input')(); button('Files').click(); await flush();
  assert.equal(typeof releaseOld, 'function');
  input.value = 'new'; input.listeners.get('input')(); button('Files').click(); await flush();
  releaseOld(); await flush();
  assert.ok(find(element => element.className === 'rb-search-result-name' && element.textContent === 'New.java'));
  assert.equal(find(element => element.className === 'rb-search-result-name' && element.textContent === 'Old.java'), undefined);
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(dialog(), undefined);
  assert.equal(closed.length, 1);
});

test('Plugins stage compatible extension changes, install VSIX and expose repository and restart state', async () => {
  const calls = [];
  let enabled = false;
  const extension = {
    identifier: { id: 'example.tool' }, displayName: 'Example Tool', publisher: 'Example',
    publisherDisplayName: 'Example', version: '1.0.0', description: 'Example extension',
    isBuiltin: false, local: { identifier: { id: 'example.tool' } },
    runtimeState: { action: 'reloadWindow' },
  };
  const uri = { scheme: 'file', fsPath: 'C:\\Packages\\example.vsix', toString: () => 'file:///C:/Packages/example.vsix' };
  const extensionsService = {
    whenInitialized: Promise.resolve(),
    async queryLocal() { calls.push(['queryLocal']); return [extension]; },
    async queryGallery() { calls.push(['queryGallery']); return { firstPage: [] }; },
    async install(item) { calls.push(['install', item]); return extension; },
    async setEnablement(item, state) { calls.push(['setEnablement', item.identifier.id, state]); enabled = state === 12; return [true]; },
    async updateRunningExtensions() { calls.push(['restartExtensions']); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    extensionsService,
    galleryService: { isEnabled: () => false },
    enablementService: { isEnabled: () => enabled, canChangeEnablement: () => true },
    fileDialogService: { async showOpenDialog() { calls.push(['diskPicker']); return [uri]; } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const action = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' });
  await flush();
  assert.ok(action('Example Tool'));
  assert.ok(action('Enable'));
  action('Enable').click();
  assert.ok(action('Disable'));
  action('Cancel').click();
  assert.equal(calls.some(call => call[0] === 'setEnablement'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' });
  await flush();
  action('Enable').click(); action('Apply').click(); await flush();
  assert.deepEqual(calls.find(call => call[0] === 'setEnablement'), ['setEnablement', 'example.tool', 12]);
  assert.ok(action('Disable'));
  action('Disable').click(); action('Apply').click(); await flush();
  assert.deepEqual(calls.filter(call => call[0] === 'setEnablement').at(-1), ['setEnablement', 'example.tool', 10]);
  action('Install from Disk…').click(); await flush();
  assert.equal(calls.some(call => call[0] === 'install'), false, 'file pick remains staged');
  action('Apply').click(); await flush();
  assert.equal(calls.find(call => call[0] === 'install')?.[1], uri);
  action('Marketplace').click(); await flush();
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('No compatible extension repository is configured')));
  assert.equal(calls.some(call => call[0] === 'queryGallery'), false);
  action('Restart Application').click(); await flush();
  assert.ok(workbench.events.some(event => event[1] === 'workbench.action.reloadWindow'));
  action('OK').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('recent changes show saved revisions in date order and use the native history comparison', async () => {
  const resource = path => ({ path, toString: () => path });
  const project = resource('/project/Account.java'), elsewhere = resource('/other/Ignore.java');
  const entry = (id, timestamp, resource) => ({ id, timestamp, workingCopy: { name: resource.path.split('/').at(-1), resource } });
  const requested = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    history: { async getAll() { return [project, elsewhere]; }, async getEntries(uri) {
      requested.push(uri);
      return [entry('first', 1000, uri), entry('latest', 2000, uri)];
    } },
    isInsideWorkspace: value => value.path.startsWith('/project/')
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  assert.deepEqual(requested, [project]);
  assert.deepEqual(Array.from(workbench.picker.items, item => item.entry.id), ['latest', 'first']);
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  const selected = workbench.events.at(-1);
  assert.equal(selected[1], 'workbench.action.localHistory.compareWithPrevious');
  assert.equal(selected[2].handle, 'latest');
  assert.equal(selected[2].uri, project);
});

test('recent changes lists each dirty workspace editor once and compares the exact resource with disk', async () => {
  const resource = (path, scheme = 'file') => ({ path, scheme, toString: () => scheme + ':' + path });
  const dirty = resource('/workspace/Dirty.java');
  const outside = resource('/elsewhere/Ignore.java');
  const scratch = resource('/workspace/Scratch.java', 'untitled');
  const saved = resource('/workspace/Saved.java');
  const item = (uri, isDirty) => ({ editor: { resource: uri, isDirty: () => isDirty, getName: () => uri.path.split('/').at(-1) } });
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [item(dirty, true), item(dirty, true), item(outside, true), item(scratch, true), item(saved, false)],
    history: { async getAll() { return []; }, async getEntries() { assert.fail('Unexpected saved entries'); } },
    isInsideWorkspace: uri => uri.path.startsWith('/workspace/')
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  assert.deepEqual(Array.from(workbench.picker.items, choice => [choice.label, choice.description]), [['Dirty.java', 'Unsaved']]);
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  assert.equal(workbench.events.at(-1)[1], 'workbench.files.action.compareWithSaved');
  assert.equal(workbench.events.at(-1)[2], dirty);
});

test('source-control comparison follows the focused Git row regardless of click settings', async () => {
  const resource = name => ({ toString: () => name });
  const sourceUri = resource('file:///repo/Change.txt');
  const head = resource('git:///repo/Change.txt?head'), index = resource('git:///repo/Change.txt?index');
  const provider = { providerId: 'git' };
  const group = { provider };
  const row = { sourceUri, resourceGroup: group, multiDiffEditorOriginalUri: head, multiDiffEditorModifiedUri: index };
  provider.groups = [group];
  group.resources = [row];
  const workbench = createWorkbench('intellij', false, 1, [], { focusedRows: [row] });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.showSelectedChange');
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);
  workbench.focus('workbench.parts.sidebar', 'workbench.scm');
  await workbench.commands.executeCommand('rocketbrain.desktop.showSelectedChange');
  const [, compare] = workbench.events.at(-1);
  assert.equal(compare.original.resource, head);
  assert.equal(compare.modified.resource, index);
});

test('Git and Commit resolve actions list only merge conflicts and open the native merge editor', async () => {
  const uri = value => ({ path: value, fsPath: value, toString: () => `file:${value}` });
  const first = uri('/repo/src/First.java'), second = uri('/repo/src/Second.java');
  const group = { id: 'merge', resources: [{ sourceUri: first }, { sourceUri: second }] };
  const providerListeners = new Set();
  const provider = {
    id: 'git-provider', providerId: 'git', name: 'repo', rootUri: uri('/repo'),
    groups: [group, { id: 'workingTree', resources: [{ sourceUri: uri('/repo/src/Unrelated.java') }] }],
    onDidChangeResources(fn) { providerListeners.add(fn); return { dispose() { providerListeners.delete(fn); } }; },
    onDidChangeResourceGroups(fn) { providerListeners.add(fn); return { dispose() { providerListeners.delete(fn); } }; }
  };
  const scm = {
    repositories: [{ id: 'repository', provider }],
    onDidAddRepository: () => ({ dispose() {} }),
    onDidRemoveRepository: () => ({ dispose() {} })
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    scm, externalCommands: { 'git.openMergeEditor': () => undefined }
  });
  await flush();
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainGitMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.resolveGitConflicts'));
  assert.ok(workbench.menus.some(row => row.id === 'scm-title' &&
    row.item.command?.id === 'rocketbrain.desktop.resolveGitConflicts'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-conflicts-dialog');
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const rows = () => descendants(dialog()).filter(element => element.className === 'rb-conflicts-row');
  await workbench.commands.executeCommand('rocketbrain.desktop.resolveGitConflicts');
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['First.java', 'Second.java']);
  assert.equal(rows()[1].children[1].textContent, 'src/Second.java');
  assert.equal(rows()[1].children[2].textContent, 'repo');
  action('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.equal(workbench.events.some(event => event[1] === 'git.openMergeEditor'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.resolveGitConflicts');
  rows()[1].click();
  action('Resolve Manually').click();
  await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(workbench.events.at(-1), ['command', 'git.openMergeEditor', second]);
  assert.equal(workbench.events.some(event => event[1] === 'git.acceptMerge' || event[1] === 'git.stage'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.resolveGitConflicts');
  group.resources = [{ sourceUri: first }];
  for (const listener of providerListeners) listener();
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['First.java']);
  group.resources = [];
  for (const listener of providerListeners) listener();
  assert.equal(action('Resolve Manually').disabled, true);
  assert.ok(descendants(dialog()).some(element => element.textContent === 'No unresolved Git conflicts.'));
  action('Cancel').click();
  assert.equal(providerListeners.size, 0);
});

test('Accept Right applies the prepared hunk to the editable original and rejects stale versions', async () => {
  const from = { start: 3, end: 7 }, to = { start: 4, end: 8 };
  let version = 1, started, finishDiff;
  let readonly = false;
  const edits = [];
  const model = { uri: { scheme: 'file' }, getVersionId: () => version };
  const source = { getVersionId: () => 1, getValueInRange(range) { assert.equal(range, from); return 'new line'; } };
  const position = { lineNumber: 4, equals: other => other === position };
  const selection = { isEmpty: () => true };
  const original = {
    getModel: () => model, hasTextFocus: () => true, getPosition: () => position, getSelection: () => selection,
    getSelections: () => [selection], getOption: () => readonly, pushUndoStop() { edits.push('undo'); },
    executeEdits(_source, changes) { edits.push(...changes); }
  };
  class Diff {
    getOriginalEditor() { return original; }
    getModifiedEditor() { return { getModel: () => source }; }
    waitForDiff() { return started ? new Promise(resolve => { finishDiff = resolve; }) : Promise.resolve(); }
    getDiffComputationResult() {
      return { quitEarly: false, changes2: [{
        original: { isEmpty: false, contains: line => line === 4 },
        innerChanges: [{ originalRange: to, modifiedRange: from }]
      }] };
    }
  }
  const diff = new Diff();
  const workbench = createWorkbench('intellij', false, 1, [], {
    diffClass: Diff, activeEditorPane: { getControl: () => diff }, pick: 'Inline'
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.compareOptions');
  assert.deepEqual(workbench.events.at(-1), ['command', 'diffEditor.setViewMode.inline']);
  await workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  assert.deepEqual(edits.map(item => typeof item === 'string' ? item : item.text), ['undo', 'new line', 'undo']);
  assert.equal(edits[1].range, to);
  readonly = true;
  await workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  assert.equal(edits.length, 3);
  readonly = false;
  started = true;
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  version++;
  finishDiff();
  await pending;
  assert.equal(edits.length, 3);
});

function fileConflictFixture({ dirty: startsDirty = false } = {}) {
  const listeners = new Map();
  const on = name => callback => {
    listeners.set(name, callback);
    return { dispose() { if (listeners.get(name) === callback) listeners.delete(name); } };
  };
  const emit = (name, value) => listeners.get(name)?.(value);
  const resource = { scheme: 'file', authority: '', path: '/project/src/Worker.java', fsPath: 'C:\\project\\src\\Worker.java',
    query: '', toString: () => 'file:///project/src/Worker.java' };
  let disk = 'base';
  let diskExists = true;
  let readFails = false;
  let writeFails = false;
  let mtime = 1;
  let buffer = 'base';
  let version = 1;
  let dirty = startsDirty;
  const writes = [];
  const model = {
    resource, isResolved: () => true, isDirty: () => dirty,
    textEditorModel: { getValue: () => buffer, getVersionId: () => version },
    createSnapshot() { const value = buffer; return { read() { const chunk = this.done ? null : value; this.done = true; return chunk; } }; },
    async revert() {
      if (!diskExists) throw Error('The disk file is missing');
      buffer = disk; version++; dirty = false; emit('revert', model); emit('dirty', model);
    },
  };
  const textFileService = {
    files: { models: [model], get: target => target.toString() === resource.toString() ? model : undefined,
      onDidResolve: on('resolve'), onDidChangeDirty: on('dirty'), onDidSave: on('save'),
      onDidRevert: on('revert'), onDidRemove: on('remove'), onDidSaveError: on('save-error') },
    async read() {
      if (readFails || !diskExists) throw Error('Cannot read disk');
      return { value: disk, mtime, etag: `etag-${mtime}` };
    },
    async write(_resource, snapshot, options) {
      writes.push(options);
      if (writeFails) throw Error('Permission denied');
      if (diskExists && (options?.mtime !== mtime || options?.etag !== `etag-${mtime}`)) throw Error('Disk changed during write');
      if (!diskExists && options) throw Error('File appeared during write');
      let value = '', part;
      while ((part = snapshot.read()) !== null) value += part;
      disk = value; diskExists = true; mtime++;
    },
  };
  const fileService = { onDidFilesChange: on('files'), async exists() { return diskExists; } };
  const hostService = { onDidChangeFocus: on('focus') };
  const workbench = createWorkbench('intellij', false, 1, [], { textFileService, fileService, hostService,
    activeEditor: { resource } });
  const dialog = () => workbench.root.querySelector('.rb-file-cache-conflict-backdrop')?.children[0];
  const button = label => dialog()?.children.at(-1).children.find(item => item.textContent === label);
  return {
    workbench, resource, model, dialog, button, writes,
    edit(value) { buffer = value; version++; dirty = true; emit('dirty', model); },
    renamed() { emit('files', { contains: (target, kind = 1) => target.toString() === resource.toString() && kind === 1 }); },
    external(value) { disk = value; mtime++; emit('files', { contains: target => target.toString() === resource.toString() }); },
    setDisk(value) { disk = value; mtime++; },
    removeDisk() { diskExists = false; emit('files', { contains: () => true }); },
    failRead(value) { readFails = value; emit('files', { contains: () => true }); },
    failWrite(value) { writeFails = value; },
    focus() { emit('focus', true); },
    saveError() { emit('save-error', model); },
    buffer: () => buffer, disk: () => disk, dirty: () => dirty,
  };
}

test('IDEA dirty buffer and external file change open File Cache Conflict; Cancel preserves both versions', async () => {
  const fixture = fileConflictFixture();
  fixture.edit('memory'); fixture.external('filesystem');
  await flush();
  assert.equal(fixture.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
  assert.deepEqual(fixture.dialog().children.at(-1).children.map(child => child.textContent),
    ['Load FS Changes', 'Keep Memory Changes', 'Show Difference', 'Cancel']);
  fixture.button('Cancel').click();
  assert.equal(fixture.dialog(), undefined);
  assert.equal(fixture.buffer(), 'memory'); assert.equal(fixture.disk(), 'filesystem');
  assert.equal(fixture.dirty(), true);

  const escape = fileConflictFixture();
  escape.edit('memory'); escape.external('filesystem'); await flush();
  escape.dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(escape.dialog(), undefined);
  assert.equal(escape.buffer(), 'memory'); assert.equal(escape.disk(), 'filesystem');
});

test('a file that gets another name with unsaved changes is no conflict, a change after that is one', async () => {
  const fixture = fileConflictFixture({ dirty: true });
  fixture.edit('memory'); fixture.renamed(); await flush();
  assert.equal(fixture.dialog(), undefined);
  fixture.focus(); await flush();
  assert.equal(fixture.dialog(), undefined);
  fixture.external('filesystem'); await flush();
  assert.equal(fixture.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
});

test('IDEA File Cache Conflict loads disk or saves memory with disk stat guard', async () => {
  const load = fileConflictFixture();
  load.edit('memory'); load.external('filesystem'); await flush();
  load.button('Load FS Changes').click(); await flush();
  assert.equal(load.buffer(), 'filesystem'); assert.equal(load.dirty(), false);
  assert.equal(load.disk(), 'filesystem'); assert.equal(load.dialog(), undefined);

  const keep = fileConflictFixture();
  keep.edit('memory'); keep.external('filesystem'); await flush();
  keep.button('Keep Memory Changes').click(); await flush();
  assert.equal(keep.disk(), 'memory'); assert.equal(keep.buffer(), 'memory');
  assert.equal(keep.dirty(), false); assert.equal(keep.dialog(), undefined);
  assert.deepEqual(keep.writes.map(row => ({ mtime: row.mtime, etag: row.etag })), [{ mtime: 2, etag: 'etag-2' }]);
});

test('IDEA File Cache Conflict Show Difference opens disk-left memory-right without saving', async () => {
  const fixture = fileConflictFixture();
  fixture.edit('memory'); fixture.external('filesystem'); await flush();
  fixture.button('Show Difference').click(); await flush();
  const opened = fixture.workbench.events.find(event => event[0] === 'open-editor' && event[1]?.original?.resource?.scheme === 'conflictResolution');
  assert.ok(opened);
  assert.equal(opened[1].modified.resource, fixture.resource);
  assert.equal(JSON.parse(opened[1].original.resource.query).scheme, 'file');
  assert.equal(fixture.disk(), 'filesystem'); assert.equal(fixture.buffer(), 'memory');
  assert.equal(fixture.dirty(), true);
});

test('IDEA File Cache Conflict rejects a second disk change and handles missing or unreadable file', async () => {
  const stale = fileConflictFixture();
  stale.edit('memory'); stale.external('first'); await flush();
  stale.external('second');
  stale.button('Keep Memory Changes').click(); await flush();
  assert.equal(stale.disk(), 'second'); assert.equal(stale.buffer(), 'memory');
  assert.equal(stale.writes.length, 0);
  assert.match(stale.dialog().children[3].textContent, /changed again/);

  const missing = fileConflictFixture();
  missing.edit('memory'); missing.removeDisk(); await flush();
  assert.equal(missing.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
  assert.equal(missing.button('Load FS Changes').disabled, true);
  missing.button('Keep Memory Changes').click(); await flush();
  assert.equal(missing.disk(), 'memory'); assert.equal(missing.dirty(), false);

  const unreadable = fileConflictFixture();
  unreadable.edit('memory'); unreadable.failRead(true); await flush();
  assert.equal(unreadable.button('Keep Memory Changes').disabled, true);
  assert.equal(unreadable.writes.length, 0);

  const denied = fileConflictFixture();
  denied.edit('memory'); denied.external('filesystem'); await flush();
  denied.failWrite(true); denied.button('Keep Memory Changes').click(); await flush();
  assert.equal(denied.disk(), 'filesystem'); assert.equal(denied.buffer(), 'memory');
  assert.equal(denied.dirty(), true);
  assert.match(denied.dialog().children[3].textContent, /Permission denied/);
});

test('IDEA File Cache Conflict rechecks on window focus and save error, but ignores unchanged disk', async () => {
  const focus = fileConflictFixture();
  focus.edit('memory'); focus.setDisk('filesystem'); focus.focus(); await flush();
  assert.equal(focus.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
  focus.button('Cancel').click();

  const save = fileConflictFixture();
  save.edit('memory'); save.setDisk('filesystem'); save.saveError(); await flush();
  assert.equal(save.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');

  const unchanged = fileConflictFixture();
  unchanged.edit('memory'); unchanged.external('base'); await flush();
  assert.equal(unchanged.dialog(), undefined);
  assert.equal(unchanged.buffer(), 'memory'); assert.equal(unchanged.dirty(), true);
});

test('IDEA File Cache Conflict rejects a stale editor buffer before either version is written', async () => {
  const fixture = fileConflictFixture();
  fixture.edit('first edit'); fixture.external('filesystem'); await flush();
  fixture.edit('second edit');
  fixture.button('Keep Memory Changes').click(); await flush();
  assert.equal(fixture.disk(), 'filesystem'); assert.equal(fixture.buffer(), 'second edit');
  assert.equal(fixture.writes.length, 0);
  assert.match(fixture.dialog().children[3].textContent, /editor changed/);
});

test('IDEA Navigation Bar defaults to the status bar and View placement changes the real path bar', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' };
  const settings = { profileStorage, workspaceFolders: [folder], activeEditor: { resource } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const bar = workbench.statusItems.children[0];
  assert.equal(bar.attributes.get('aria-label'), 'Navigation Bar');
  assert.deepEqual(bar.children.filter(child => child.tag === 'button').map(child => child.textContent),
    ['demo', 'src', 'Hello.java']);
  assert.equal(workbench.contextValue('rocketbrain.navigationBarPlacement'), 'status');
  const appearance = workbench.menuRegistry.getMenuItems('appearance');
  const navigationRow = appearance.find(item => item.title === 'Navigation Bar' && item.submenu);
  assert.ok(navigationRow, 'View > Appearance keeps the recorded Navigation Bar submenu');
  const choices = workbench.menuRegistry.getMenuItems(navigationRow.submenu);
  assert.deepEqual(choices.filter(item => ['rocketbrain.desktop.navigationBar.top',
    'rocketbrain.desktop.navigationBar.status', 'rocketbrain.desktop.navigationBar.hidden'].includes(item.command?.id))
    .map(item => item.command.title),
    ['Top', 'In Status Bar', "Don't Show"]);
  assert.equal(choices.find(item => item.command?.id === 'rocketbrain.desktop.navigationBar.toggleShowMembers')
    .command.title, 'Show Members');
  assert.equal(choices.find(item => item.command?.id === 'rocketbrain.desktop.navigationBar.toggleShowMembers')
    .command.toggled.serialize(), 'rocketbrain.navigationBarShowMembers == true');
  assert.equal(choices.find(item => item.command?.id === 'rocketbrain.desktop.navigationBar.status')
    .command.toggled.serialize(), 'rocketbrain.navigationBarPlacement == status');
  assert.equal(appearance.some(item => item.command?.id === 'breadcrumbs.toggle'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.navigationBar.top');
  assert.equal(workbench.part('workbench.parts.titlebar').children[0].children.at(-1), bar);
  assert.equal(workbench.root.classList.contains('rb-navigation-top'), true);
  assert.equal(bar.hidden, false);
  await workbench.commands.executeCommand('rocketbrain.desktop.showMainMenuAbove');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true);
  assert.equal(workbench.root.classList.contains('rb-navigation-top'), true);
  await workbench.commands.executeCommand('rocketbrain.desktop.navigationBar.hidden');
  assert.equal(bar.hidden, true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'), false);
  assert.equal(workbench.root.classList.contains('rb-navigation-top'), false);
  assert.equal(workbench.events.some(event => event[1] === 'breadcrumbs.toggle'), false);
  assert.equal(profileStorage.get('rocketbrain.workbench.navigationBarPlacement.v1'), 'hidden');
  const reopened = createWorkbench('intellij', false, 1, [], settings);
  assert.equal(reopened.contextValue('rocketbrain.navigationBarPlacement'), 'hidden');
  assert.equal(reopened.statusItems.children[0].hidden, true);
  await reopened.commands.executeCommand('rocketbrain.desktop.navigationBar.status');
  assert.equal(reopened.statusItems.children[0].hidden, false);
  reopened.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(reopened.statusItems.children[0].hidden, false, 'DataGrip shows the path in its status bar too');
});

test('the Navigation Bar places query consoles and table data below their data source', async () => {
  const resource = { scheme: 'file', path: '/storage/query-consoles/4f/console.sql', toString: () => 'file:/console.sql' };
  let name = 'console.sql', named;
  const settings = { activeEditor: { resource, getName: () => name, onDidChangeLabel: listener => { named = listener; return { dispose() {} }; } } };
  const workbench = createWorkbench('datagrip', false, 1, [], settings);
  workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', true);
  const bar = workbench.statusItems.children[0], labels = () => bar.children.filter(child => child.tag === 'button').map(child => child.textContent);
  assert.deepEqual(labels(), ['Database Consoles', 'console.sql']);
  name = 'console [second.sqlite]'; named();
  assert.deepEqual(labels(), ['Database Consoles', 'second.sqlite', 'console [second.sqlite]'], 'the name of a restored console comes later');
  bar.children[0].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.databases'));
  settings.activeEditor = { resource: { scheme: 'webview-panel', path: 'webview-rocketbrain.tableData-1' }, getName: () => 'crate' };
  workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', false);
  assert.equal(bar.hidden, true, 'a page without a place has no path');
  workbench.updateContext('rocketbrain.navigationPath', JSON.stringify(['Database', 'second.sqlite', 'main', 'tables', 'crate']));
  assert.deepEqual(labels(), ['Database', 'second.sqlite', 'main', 'tables', 'crate']);
  assert.equal(bar.hidden, false);
});

test('DataGrip managed table DDL shows its clickable object path at the bottom', async () => {
  const resource = { scheme: 'rocketbrain-object-source',
    path: '/Database/RB Maria 01630/rocketbrain_fixture/tables/departments',
    query: 'rbDdlProfile=RB Maria 01630' };
  const workbench = createWorkbench('datagrip', false, 1, [], { activeEditor: { resource } });
  const bar = workbench.statusItems.children[0];
  assert.equal(bar.hidden, false);
  assert.equal(bar.parentElement, workbench.statusItems, 'DataGrip DDL path stays in the status bar');
  assert.deepEqual(bar.children.filter(child => child.tag === 'button').map(child => child.textContent),
    ['Database', 'RB Maria 01630', 'rocketbrain_fixture', 'tables', 'departments']);
  bar.children.find(child => child.textContent === 'tables').click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.databases'));
  const unplaced = createWorkbench('datagrip', false, 1, [], { activeEditor: { resource: { scheme: 'rocketbrain-object-source', path: resource.path, query: '' } } });
  assert.equal(unplaced.statusItems.children[0].hidden, true);
  const ordinary = createWorkbench('datagrip', false, 1, [], { activeEditor: { resource: { scheme: 'file', path: '/project/query.sql' } } });
  assert.equal(ordinary.statusItems.children[0].hidden, false);
});

test('View Appearance Status Bar Widgets lists the recorded widgets and toggles the entries behind them', async () => {
  const hiddenStatusbarEntries = new Set(['status.editor.eol']);
  const settings = { statusbarEntries: [], hiddenStatusbarEntries };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const appearance = workbench.menuRegistry.getMenuItems('appearance');
  const statusBar = appearance.find(item => item.command?.title === 'Status Bar');
  const widgets = appearance.find(item => item.title === 'Status Bar Widgets');
  assert.equal(widgets.submenu.id, 'RocketbrainStatusBarWidgetsMenu');
  assert.equal(widgets.order > statusBar.order, true);
  const submenu = () => workbench.menuRegistry.getMenuItems(widgets.submenu);
  const item = title => submenu().find(entry => entry.command.title === title);
  // IntelliJ IDEA 2026.3 lists these; Status Text sits apart above the widgets.
  assert.deepEqual(submenu().map(entry => entry.command.title), ['Status Text', 'File System Sync', 'Aggregator',
    'Grid Position', 'Line:Column Number', 'Language Services', 'Line Separator', 'File Encoding', 'Power Save Mode',
    'Editor Selection Mode', 'Indentation', 'MCP Server', 'JSON Schema', 'Read-Only Attribute', 'Memory Indicator']);
  assert.deepEqual([...new Set(submenu().map(entry => entry.group))], ['text', 'widgets']);
  assert.equal(item('File System Sync').command.precondition.serialize(), 'false');
  assert.deepEqual(['Power Save Mode', 'Memory Indicator'].map(title => item(title).command.precondition), [undefined, undefined]);
  const line = item('Line:Column Number'), separator = item('Line Separator');
  assert.equal(workbench.contextValue(line.command.toggled.serialize().split(' ')[0]), true);
  assert.equal(workbench.contextValue(separator.command.toggled.serialize().split(' ')[0]), false);

  await workbench.commands.executeCommand(line.command.id);
  assert.equal(hiddenStatusbarEntries.has('status.editor.selection'), true);
  assert.equal(workbench.contextValue(line.command.toggled.serialize().split(' ')[0]), false);
  workbench.statusbarService.updateEntryVisibility('status.editor.eol', true);
  assert.equal(workbench.contextValue(separator.command.toggled.serialize().split(' ')[0]), true);
  await workbench.commands.executeCommand(item('Read-Only Attribute').command.id);
  assert.equal(hiddenStatusbarEntries.has('rocketbrain-local.rocketbrain.readOnlyAttribute'), true);

  // DataGrip 2026.3 adds Encoding and Notifications.
  const database = createWorkbench('datagrip', false, 1, [], settings);
  const databaseWidgets = database.menuRegistry.getMenuItems('appearance')
    .find(entry => entry.title === 'Status Bar Widgets');
  const titles = database.menuRegistry.getMenuItems(databaseWidgets.submenu).map(entry => entry.command.title);
  assert.deepEqual(titles.slice(-6), ['MCP Server', 'JSON Schema', 'Encoding', 'Read-Only Attribute', 'Notifications',
    'Memory Indicator']);
});

test('the status bar opens the recorded menu with the Navigation Bar placement and the widgets', async () => {
  const hiddenStatusbarEntries = new Set(['status.editor.eol']);
  const settings = { statusbarEntries: [], hiddenStatusbarEntries };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  const label = row => (row.tag === 'hr' ? '-' : (row.children[0] ?? row).textContent);
  const open = target => {
    let prevented = false;
    target.part('workbench.parts.statusbar').listeners.get('contextmenu')({ clientX: 900, clientY: 820,
      preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
    assert.equal(prevented, true, 'the Code OSS status bar menu does not open');
    return target.root.children.find(child => child.attributes?.get('aria-label') === 'Status bar');
  };
  let menu = open(workbench);
  const row = text => menu.children.find(entry => label(entry) === text);
  assert.deepEqual(menu.children.map(label), ['Status Text', 'Navigation Bar', '-', 'File System Sync',
    'Line:Column Number', 'Language Services', 'Line Separator', 'File Encoding', 'Power Save Mode', 'Indentation',
    'MCP Server', 'Read-Only Attribute', 'Memory Indicator']);
  assert.equal(row('Line:Column Number').attributes.get('aria-checked'), 'true');
  assert.equal(row('Line Separator').attributes.get('aria-checked'), 'false');
  assert.equal(row('MCP Server').disabled, true);
  const placement = row('Navigation Bar').children[1];
  assert.deepEqual(placement.children.map(label), ['Top', 'In Status Bar', "Don't Show", '-', 'Show Members']);
  assert.equal(placement.children[1].attributes.get('aria-checked'), 'true');

  row('Line Separator').click();
  assert.equal(hiddenStatusbarEntries.has('status.editor.eol'), false);
  assert.equal(workbench.root.children.includes(menu), false);
  menu = open(workbench);
  row('Navigation Bar').children[1].children[0].click();
  await flush();
  assert.equal(workbench.contextValue('rocketbrain.navigationBarPlacement'), 'top');

  const database = createWorkbench('datagrip', false, 1, [], settings);
  await flush();
  menu = open(database);
  assert.deepEqual(menu.children.map(label).slice(-5), ['MCP Server', 'Encoding', 'Read-Only Attribute', 'Notifications',
    'Memory Indicator']);
});

test('IntelliJ IDEA mode keeps the Notifications tool window on the right tool window bar', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const notifications = workbench.javaRightTools.children[0];
  assert.equal(notifications.attributes.get('aria-label'), 'Notifications');
  notifications.click();
  await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-db-notifications'), 2,
    'the Notifications tool window opens on the right, as in IntelliJ IDEA');
});

test('IDEA Navigation Bar focuses with Alt+Home command and navigates project, folder, file and active symbol', async () => {
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' };
  const editorCalls = [];
  let cursorListener;
  const editor = {
    getModel: () => ({ uri: resource }), getPosition: () => ({ lineNumber: 5, column: 5 }),
    onDidChangeCursorPosition(fn) { cursorListener = fn; return { dispose() { cursorListener = undefined; } }; },
    onDidChangeModel() { return { dispose() {} }; },
    setPosition(position) { editorCalls.push(['position', position]); },
    revealPositionInCenter(position) { editorCalls.push(['reveal', position]); },
    focus() { editorCalls.push(['focus']); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [folder], activeEditor: { resource }, activeTextEditorControl: editor,
    externalCommands: { 'vscode.executeDocumentSymbolProvider': () => [{
      name: 'Hello', range: { start: { line: 0, character: 0 }, end: { line: 20, character: 0 } },
      children: [{ name: 'run', range: { start: { line: 3, character: 0 }, end: { line: 8, character: 0 } },
        selectionRange: { start: { line: 3, character: 6 } } }],
    }] },
  });
  await flush();
  const bar = workbench.statusItems.children[0];
  const buttons = () => bar.children.filter(child => child.tag === 'button');
  assert.deepEqual(buttons().map(button => button.textContent), ['demo', 'src', 'Hello.java', 'Hello', 'run']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'), true);
  assert.equal(workbench.activeElement, buttons()[0]);
  bar.listeners.get('keydown')({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(workbench.activeElement, buttons()[1]);
  buttons()[0].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.project.revealUri' && event[2].path === '/workspace/demo'));
  buttons()[1].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.project.revealUri' && event[2].path === '/workspace/demo/src'));
  buttons()[2].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-editor' && event[1].resource === resource));
  buttons()[4].click(); await flush();
  assert.equal(editorCalls[0][0], 'position');
  assert.equal(editorCalls[0][1].lineNumber, 4);
  assert.equal(editorCalls[0][1].column, 7);
  cursorListener(); await flush();
  assert.equal(buttons().at(-1).textContent, 'run');
});

test('IDEA Navigation Bar Show Members toggles field and method segments and survives a new window', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' };
  let caret = { lineNumber: 5, column: 3 };
  let cursorListener;
  const editor = { getModel: () => ({ uri: resource }), getPosition: () => caret,
    onDidChangeCursorPosition(fn) { cursorListener = fn; return { dispose() { cursorListener = undefined; } }; },
    onDidChangeModel: () => ({ dispose() {} }), focus() {} };
  const symbols = [{ name: 'Hello', kind: 4,
    range: { start: { line: 0, character: 0 }, end: { line: 20, character: 0 } },
    children: [{ name: 'run', kind: 5,
      range: { start: { line: 3, character: 0 }, end: { line: 8, character: 0 } } },
    { name: 'count', kind: 7,
      range: { start: { line: 10, character: 0 }, end: { line: 10, character: 12 } } }] }];
  const settings = { profileStorage, workspaceFolders: [folder], activeEditor: { resource },
    activeTextEditorControl: editor,
    externalCommands: { 'vscode.executeDocumentSymbolProvider': () => symbols } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const bar = workbench.statusItems.children[0];
  const labels = () => bar.children.filter(child => child.tag === 'button').map(child => child.textContent);
  await flush();
  assert.deepEqual(labels(), ['demo', 'src', 'Hello.java', 'Hello', 'run']);
  assert.equal(workbench.contextValue('rocketbrain.navigationBarShowMembers'), true);
  await workbench.commands.executeCommand('rocketbrain.desktop.navigationBar.toggleShowMembers');
  await flush();
  assert.deepEqual(labels(), ['demo', 'src', 'Hello.java', 'Hello']);
  assert.equal(profileStorage.get('rocketbrain.workbench.navigationBarShowMembers.v1'), 'false');
  caret = { lineNumber: 11, column: 3 }; cursorListener(); await flush();
  assert.deepEqual(labels(), ['demo', 'src', 'Hello.java', 'Hello']);
  const reopened = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  const reopenedBar = reopened.statusItems.children[0];
  const reopenedLabels = () => reopenedBar.children.filter(child => child.tag === 'button').map(child => child.textContent);
  assert.equal(reopened.contextValue('rocketbrain.navigationBarShowMembers'), false);
  assert.deepEqual(reopenedLabels(), ['demo', 'src', 'Hello.java', 'Hello']);
  await reopened.commands.executeCommand('rocketbrain.desktop.navigationBar.toggleShowMembers');
  await flush();
  assert.deepEqual(reopenedLabels(), ['demo', 'src', 'Hello.java', 'Hello', 'count']);
  assert.equal(profileStorage.get('rocketbrain.workbench.navigationBarShowMembers.v1'), 'true');
});

async function completeSyntheticClone(workbench) {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeClone = descendants(workbench.homeSidebar).find(element => element.attributes.get('aria-label') === 'Clone Repository');
  homeClone.click();
  await flush();
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  assert.ok(dialog);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  field('URL').value = 'https://example.invalid/sample.git';
  field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\sample';
  field('Clone into').listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush();
  await flush();
  assert.ok(action('Yes'), 'Clone success asks whether to create a project');
  action('Yes').click();
  assert.ok(action('Trust Project'), 'Open confirmation leads to workspace trust');
  return { dialog, action, descendants };
}

test('the native shell docks Java and database tools around the editor and restores each mode', async () => {
  const { button, events, kinds, viewContainers, root, visible, partSizes } = createWorkbench();
  await flush();
  assert.equal(root.dataset.rocketbrainMode, 'java');
  assert.equal(button('Java Mode').attributes.get('aria-pressed'), 'true');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === false && event[2] === 'workbench.parts.activitybar'));
  assert.equal(kinds.get('workbench.view.debug'), 1);
  // Structure waits in its Explorer until it opens split below Project, as the original's Left Bottom tool window.
  assert.equal(kinds.get('outline'), 0);
  assert.equal(viewContainers.get('outline'), 'workbench.view.explorer');
  assert.equal(events.some(event => event[0] === 'panel-position'), false);
  assert.equal(events.some(event => event[0] === 'open-view' && event[1] === 'outline'), false);

  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(root.dataset.rocketbrainMode, 'database');
  assert.equal(button('Database Mode').attributes.get('aria-pressed'), 'true');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain-database-files'), 2);
  assert.equal(kinds.get('workbench.view.explorer'), 0);
  assert.equal(viewContainers.get('outline'), 'workbench.view.explorer',
    'DataGrip returns native Outline to its Explorer container instead of showing a right-dock tab');
  assert.equal(events.some(event => event[0] === 'panel-position'), false);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(visible.has(1), false);
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 480);

  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.explorer'), 0);
  assert.equal(viewContainers.get('outline'), 'workbench.view.explorer', 'Java does not dock Structure on the right');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(visible.has(2), false);
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 440);
  assert.ok(events.some(event => event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain'));
});

test('a custom Java view container stays in place when switching to DataGrip and back', async () => {
  const custom = {
    locations: {}, viewLocations: { outline: 0 }, outlineContainer: 'workbench.view.extension.rocketbrain-infrastructure',
    visible: { sidebar: 'workbench.view.extension.rocketbrain' },
    parts: { sidebar: true, auxiliary: false, panel: false }, structureVisible: false,
    panelPosition: 2, sideBarPosition: 0,
  };
  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.java', 'custom'],
    ['rocketbrain.workbench.layoutState.java', JSON.stringify(custom)],
  ]);
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  assert.equal(workbench.viewContainers.get('outline'), 'workbench.view.extension.rocketbrain-infrastructure');
  workbench.button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.viewContainers.get('outline'), 'workbench.view.extension.rocketbrain-infrastructure');
  workbench.button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.viewContainers.get('outline'), 'workbench.view.extension.rocketbrain-infrastructure');
});

test('a custom DataGrip layout can keep Outline in the right dock', async () => {
  const custom = {
    locations: {}, viewLocations: { outline: 2 }, outlineContainer: 'outline',
    visible: { sidebar: 'workbench.view.extension.rocketbrain-database', auxiliary: 'outline' },
    parts: { sidebar: true, auxiliary: true, panel: false }, structureVisible: true,
    panelPosition: 2, sideBarPosition: 0,
  };
  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.database', 'custom'],
    ['rocketbrain.workbench.layoutState.database', JSON.stringify(custom)],
  ]);
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  workbench.button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.kinds.get('outline'), 2);
  assert.equal(workbench.viewContainers.get('outline'), 'outline');
  assert.equal(workbench.visible.get(2), 'outline');
});

test('the header keeps project and branch first while the Java rail separates upper and lower tools', async () => {
  const { header, javaTools, javaBottomTools, button, menus, events } = createWorkbench('intellij');
  await flush();
  assert.deepEqual(header.children.map(group => group.className), [
    'rb-header-project', 'rb-header-branch', 'rb-header-run-configuration', 'rb-database-top-tools',
    'rb-workbench-actions', 'rb-workbench-actions', 'rb-workbench-modes', 'rb-workbench-utilities',
  ]);
  assert.deepEqual(javaTools.children.map(item => item.attributes.get('aria-label')), ['Project', 'Structure', 'Bookmarks', 'Commit']);
  const labels = items => items.map(item => item.attributes.get('aria-label'));
  // The IntelliJ IDEA bar order. TODO and Run to Documentation join the bar once opened; Commit needs a Git repository.
  assert.deepEqual(labels(javaBottomTools.children),
    ['Messages', 'Dependency Viewer', 'TODO', 'Run', 'Debug', 'Cover', 'Build', 'Find', 'Documentation', 'Services', 'Terminal', 'Problems', 'Version Control']);
  assert.deepEqual(labels(javaBottomTools.children.filter(item => !item.hidden)), ['Services', 'Terminal', 'Problems', 'Version Control']);
  assert.deepEqual(labels(javaTools.children.filter(item => !item.hidden)), ['Project', 'Structure']);
  button('Find').click();
  await flush();
  assert.deepEqual(events.at(-1), ['open-view', 'rocketbrain.java.findResults']);
  assert.equal(button('Find').hidden, false, 'Find stays on the bar once it has been opened');
  assert.equal(button('Find').classList.contains('rb-workbench-compact'), true);
  assert.equal(button('More Tools').parentElement.className, 'rb-workbench-tool-rail');
  const tools = menus.filter(({ id }) => id?.id === 'RocketbrainToolWindowsMenu')
    .map(({ item }) => item.command.title);
  for (const label of ['Commit', 'Version Control', 'Maven', 'Gradle', 'Bookmarks', 'Debug', 'Output', 'Services', 'Java Tools', 'Infrastructure']) {
    assert.ok(tools.includes(label), `${label} stays available through View > Tool Windows`);
  }
});

test('header Project menu routes database project actions and Java Import through native commands', async () => {
  const projectPicks = ['New Project…', 'Open Project…', 'Recent Projects', 'Attach Directory…'];
  const database = createWorkbench('datagrip', false, 1, [], {
    picks: projectPicks,
  });
  await flush();
  const databaseProject = database.header.children[0].children[0];
  for (const expected of ['rocketbrain.db.project.new', 'rocketbrain.db.project.open',
    'rocketbrain.db.project.recent', 'rocketbrain.db.project.attachDirectory']) {
    databaseProject.click();
    await flush();
    await flush();
    assert.ok(database.events.some(event => event[0] === 'command' && event[1] === expected),
      JSON.stringify({ picks: database.events.filter(event => event[0] === 'pick'), remaining: projectPicks }));
  }
  const java = createWorkbench('intellij', false, 1, [], { pick: 'Import Project…' });
  await flush();
  java.header.children[0].children[0].click();
  await flush();
  await flush();
  assert.ok(java.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.importProject'));
  assert.ok(java.menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.java.importProject'));
  const javaOpen = createWorkbench('intellij', false, 1, [], { pick: 'Open Project…' });
  await flush();
  javaOpen.header.children[0].children[0].click();
  await flush();
  await flush();
  assert.ok(javaOpen.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.openProject'));
});

test('Quick Switch waits for a mode layout and keeps both picker stages open through focus changes', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const options = [];
  const { button, commands, events } = createWorkbench('intellij', false, 1, [], {
    picks: ['Layout', 'Default'],
    beforeOpenViewContainer: id => id === 'workbench.view.extension.rocketbrain-database' ? gate : undefined,
    onPick: (_items, pickOptions) => options.push(pickOptions),
  });
  await flush();
  button('Database Mode').listeners.get('click')();
  await flush();
  const quickSwitch = commands.executeCommand('rocketbrain.desktop.quickSwitchScheme');
  await flush();
  assert.equal(events.some(event => event[0] === 'pick' && event[1] === 'Quick Switch Scheme'), false);
  release();
  await quickSwitch;
  assert.deepEqual(options.map(value => value.placeHolder), ['Quick Switch Scheme', 'Layout']);
  assert.ok(options.every(value => value.ignoreFocusLost === true));
});

test('DataGrip header tool bar opens tools, unpins and pins icons, and toggles independently of side bars', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  const { button, commands, events, header, profileStorage, root } = workbench;
  await flush();
  const topBar = header.children.find(group => group.className === 'rb-database-top-tools');
  const pinned = topBar.children[0];
  const topButton = label => pinned.children.find(item => item.attributes.get('aria-label') === label);
  assert.equal(topBar.hidden, false);
  assert.deepEqual(pinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Explorer', 'Database Output', 'Files']);
  topButton('Database Output').listeners.get('click')();
  await flush();
  assert.ok(events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-query-panel'));
  assert.equal(workbench.partSizes.get('workbench.parts.panel').height, 297);
  topButton('Database Output').listeners.get('contextmenu')({ clientX: 100, clientY: 30,
    preventDefault() {}, stopPropagation() {} });
  const contextMenu = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const unpin = contextMenu.children.map(child => child.children[0] ?? child).find(child => child.textContent === 'Unpin');
  assert.ok(unpin);
  unpin.listeners.get('click')();
  assert.equal(topButton('Database Output'), undefined);
  assert.ok(JSON.parse(profileStorage.get('rocketbrain.workbench.databasePinnedTools'))
    .every(id => id !== 'workbench.view.extension.rocketbrain-query-panel'));
  button('More Database Tool Windows').listeners.get('click')();
  await flush();
  const more = root.children.find(child => child.className.includes('rb-more-tool-windows-menu'));
  const pin = more.children.find(row => row.attributes.get('aria-label') === 'Database Output').children.at(-1);
  pin.listeners.get('click')({ preventDefault() {}, stopPropagation() {} });
  assert.ok(topButton('Database Output'));
  assert.ok(root.children.includes(more));
	const sideBarEvents = events.filter(event => event[0] === 'hidden' && event[2] === 'workbench.parts.activitybar').length;
  await commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(topBar.hidden, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.singleToolWindowBar'), 'false');
  assert.equal(events.filter(event => event[0] === 'hidden' && event[2] === 'workbench.parts.activitybar').length, sideBarEvents + 1);
  assert.deepEqual(events.at(-1), ['hidden', false, 'workbench.parts.activitybar']);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(topBar.hidden, true);
  await commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(topBar.hidden, false);
});

test('Database Output Window view mode hosts one result webview and releases it on native close', async () => {
  const messages = [], closed = [], placements = [];
  const webview = {
    container: { style: {} },
    claim(...args) { placements.push(['claim', ...args]); },
    setAnchorElement(...args) { placements.push(['anchor', ...args]); },
    setHtml(value) { placements.push(['html', value]); },
    postMessage(value) { messages.push(value); return Promise.resolve(true); },
    onMessage(handler) { this.receive = handler; return { dispose() { webview.receive = undefined; } }; },
    focus() { placements.push(['focus']); },
    release() { placements.push(['release']); },
    dispose() { placements.push(['dispose']); },
  };
  const mode = { value: 'window' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [] }), inspect: () => ({}),
      getValue: key => key === 'rocketbrain.database.resultToolWindowViewMode' ? mode.value : undefined,
      async updateValue(key, value) { if (key === 'rocketbrain.database.resultToolWindowViewMode') mode.value = value; },
    },
    webviewService: { createWebviewOverlay: () => webview },
    externalCommands: {
      'rocketbrain.results.windowMessage': value => messages.push(value),
      'rocketbrain.results.windowClosed': value => closed.push(value),
    },
  });
  await flush();
  const token = 'a'.repeat(64), request = { token, extensionRoot: 'file:///extension', focus: true };
  const response = await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.open', request);
  assert.match(response.script, /results\.js$/);
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(workbench.auxiliaryWindows[0].options.nativeTitlebar, true);
  assert.equal(placements.find(item => item[0] === 'claim')[2], workbench.auxiliaryWindows[0].window);
  assert.equal(placements.find(item => item[0] === 'anchor')[1].parentElement.className,
    'rb-results-window-shell');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.setHtml',
    { token, html: '<p>Result</p>' }), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.postMessage',
    { token, message: { type: 'results' } }), true);
  webview.receive({ message: { type: 'ready' } });
  await flush();
  assert.ok(messages.some(message => message?.message?.type === 'ready'));
  assert.ok(workbench.events.some(event => event[0] === 'close-view' && event[1] === 'rocketbrain.results'));
  assert.deepEqual(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.open', request), response,
    'opening the selected result window does not duplicate its webview');
  assert.equal(workbench.auxiliaryWindows.length, 1);
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.deepEqual(closed, [token]);
  assert.equal(placements.some(item => item[0] === 'release'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.postMessage',
    { token, message: { type: 'results' } }), false);
});

test('Database Output View Mode menu changes the real host and Output focus setting cancels or applies', async () => {
  const key = 'rocketbrain.database.moveFocusToToolWindowInWindowMode';
  const mode = { value: 'dock-pinned' }, writes = [], calls = [];
  let focus = false;
  const configurationService = {
    keys: () => ({ default: [key] }),
    getValue: name => name === 'rocketbrain.database.resultToolWindowViewMode' ? mode.value : undefined,
    inspect: name => name === key ? { defaultValue: false, userValue: focus } : {},
    async updateValue(name, value, target) {
      writes.push([name, value, target]);
      if (name === key) focus = value;
      if (name === 'rocketbrain.database.resultToolWindowViewMode') mode.value = value;
    },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService,
    externalCommands: {
      'rocketbrain.results.canOpenWindow': () => true,
      'rocketbrain.results.openWindow': () => { calls.push('open'); return true; },
      'rocketbrain.results.closeWindow': () => calls.push('close'),
    },
  });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const openMenu = () => {
    workbench.button('Database Output').listeners.get('contextmenu')({ clientX: 100, clientY: 30,
      preventDefault() {}, stopPropagation() {} });
  };
  openMenu();
  const window = descendants(menu()).find(element => element.textContent === 'Window' &&
    element.attributes.get('role') === 'menuitemradio');
  assert.ok(window, 'Window appears below the actual Database Output View Mode menu');
  window.click(); await flush();
  assert.equal(mode.value, 'window');
  assert.deepEqual(calls, ['open']);
  openMenu();
  const dock = descendants(menu()).find(element => element.textContent === 'Dock Pinned' &&
    element.attributes.get('role') === 'menuitemradio');
  dock.click(); await flush();
  assert.equal(mode.value, 'dock-pinned');
  assert.deepEqual(calls, ['open', 'close']);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') ===
    'Move focus to the tool window in window mode');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.equal(writes.some(write => write[0] === key), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.findLast(write => write[0] === key), [key, true, 2]);
});

test('DataGrip header tool window bar right-click toggles names and persists the choice', async () => {
  const first = createWorkbench('datagrip');
  await flush();
  const bar = first.header.children.find(group => group.className === 'rb-database-top-tools');
  let prevented = false;
  bar.listeners.get('contextmenu')({ clientX: 300, clientY: 40,
    preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  const menu = () => first.root.children.find(child => child.className.includes('rb-database-bar-context-menu'));
  assert.ok(menu());
  assert.equal(menu().children[0].textContent, 'Show Tool Window Names');
  assert.equal(menu().children[0].attributes.get('aria-checked'), 'false');
  menu().children[0].listeners.get('click')();
  assert.equal(menu(), undefined);
  assert.equal(bar.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.databaseToolWindowNames'), 'true');

  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage: first.profileStorage });
  await flush();
  const restoredBar = restored.header.children.find(group => group.className.includes('rb-database-top-tools'));
  assert.equal(restoredBar.classList.contains('rb-show-tool-window-names'), true);
  restoredBar.listeners.get('contextmenu')({ clientX: 300, clientY: 40,
    preventDefault() {}, stopPropagation() {} });
  const restoredMenu = restored.root.children.find(child => child.className.includes('rb-database-bar-context-menu'));
  assert.equal(restoredMenu.children[0].attributes.get('aria-checked'), 'true');
  let escaped = false;
  restored.documentListeners.get('keydown')({ key: 'Escape',
    preventDefault() { escaped = true; }, stopPropagation() {} });
  assert.equal(escaped, true);
  assert.equal(restored.root.children.some(child => child.className.includes('rb-database-bar-context-menu')), false);
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-database-top-tools\.rb-show-tool-window-names/);
});

test('side tool window bars open the names menu in place and share the header preference', async () => {
  const first = createWorkbench('intellij');
  await flush();
  let prevented = false;
  first.rail.listeners.get('contextmenu')({ clientX: 19, clientY: 100,
    preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  const menu = () => first.root.children.find(child => child.className.includes('rb-side-bar-context-menu'));
  assert.equal(menu().children[0].textContent, 'Show Tool Window Names');
  assert.equal(menu().children[0].attributes.get('aria-checked'), 'false');
  menu().children[0].click();
  assert.equal(menu(), undefined);
  assert.equal(first.rail.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(first.javaRightTools.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.toolWindowNames'), 'true');
  first.javaRightTools.listeners.get('contextmenu')({ clientX: 1410, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  assert.equal(menu().children[0].attributes.get('aria-checked'), 'true');
  first.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(menu(), undefined);
  assert.equal(first.activeElement, first.javaRightTools, 'Escape returns focus to the clicked side bar');

  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage: first.profileStorage });
  await flush();
  const header = restored.header.children.find(group => group.className.includes('rb-database-top-tools'));
  assert.equal(header.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(restored.rail.classList.contains('rb-show-tool-window-names'), true);
  await restored.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(restored.activityBarVisible, true);
  restored.rail.listeners.get('contextmenu')({ clientX: 19, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  const sideMenu = restored.root.children.find(child => child.className.includes('rb-side-bar-context-menu'));
  assert.equal(sideMenu.children[0].attributes.get('aria-checked'), 'true');
  sideMenu.children[0].click();
  assert.equal(restored.rail.classList.contains('rb-show-tool-window-names'), false);
  assert.equal(header.classList.contains('rb-show-tool-window-names'), false);
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-workbench-tool-rail\.rb-show-tool-window-names \.rb-workbench-button > \.rb-workbench-label/);
});

test('double Alt hold temporarily reveals hidden side bars without persisting or changing focus', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(workbench.activityBarVisible, false);
  const saved = workbench.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java');
  const position = workbench.sidebarPosition;
  const visibleTools = [...workbench.visible];
  const editor = workbench.part('workbench.parts.editor');
  editor.focus();
  const keydown = (key, options = {}) => workbench.windowListeners.get('keydown')({ key,
    repeat: false, ctrlKey: false, shiftKey: false, metaKey: false,
    preventDefault() {}, ...options });
  const keyup = key => workbench.windowListeners.get('keyup')({ key });
  keydown('Alt'); keyup('Alt');
  assert.equal(workbench.activityBarVisible, false, 'one Alt press leaves the saved state intact');
  keydown('Alt');
  assert.equal(workbench.activityBarVisible, true);
  assert.equal(workbench.javaRightTools.hidden, false);
  assert.equal(workbench.activeElement, editor);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), saved);
  assert.equal(workbench.sidebarPosition, position);
  assert.deepEqual([...workbench.visible], visibleTools, 'the gesture does not open a tool window');
  workbench.rail.focus();
  keyup('Alt');
  assert.equal(workbench.activityBarVisible, false);
  assert.equal(workbench.javaRightTools.hidden, true);
  assert.equal(workbench.activeElement, editor, 'release restores focus if the temporary bar held it');
  keydown('Alt'); keyup('Alt'); keydown('4', { altKey: true });
  assert.equal(workbench.activityBarVisible, false, 'an Alt shortcut does not trigger the gesture');
  keydown('Alt'); keyup('Alt'); keydown('Alt');
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  keyup('Alt');
  assert.equal(workbench.activityBarVisible, true, 'an explicit toggle replaces the temporary state');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), 'false');

  const database = createWorkbench('datagrip');
  await flush();
  const dbDown = key => database.windowListeners.get('keydown')({ key, repeat: false,
    ctrlKey: false, shiftKey: false, metaKey: false, preventDefault() {} });
  const dbUp = key => database.windowListeners.get('keyup')({ key });
  dbDown('Alt'); dbUp('Alt'); dbDown('Alt');
  assert.equal(database.activityBarVisible, true);
  assert.equal(database.javaRightTools.hidden, true, 'the Java right bar stays out of Database mode');
  database.windowListeners.get('blur')();
  assert.equal(database.activityBarVisible, false);
  assert.equal(database.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.database'), undefined);
  dbDown('Alt'); dbUp('Alt'); dbDown('Alt');
  database.button('Java Mode').click(); await flush();
  assert.equal(database.activityBarVisible, true, 'switching modes applies the Java bar preference');
  assert.equal(database.javaRightTools.hidden, false);
});

test('DataGrip top tool buttons retain their dragged order across a profile restart', async () => {
  const first = createWorkbench('datagrip');
  await flush();
  const topBar = first.header.children.find(group => group.className === 'rb-database-top-tools');
  const pinned = topBar.children[0];
  const topButton = label => pinned.children.find(item => item.attributes.get('aria-label') === label);
  const dataTransfer = { setData() {}, dropEffect: '' };
  topButton('Database Output').listeners.get('dragstart')({ dataTransfer });
  let accepted = false;
  topButton('Database Explorer').listeners.get('dragover')({ dataTransfer,
    preventDefault() { accepted = true; }, stopPropagation() {} });
  assert.equal(accepted, true);
  topButton('Database Explorer').listeners.get('drop')({ dataTransfer, preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(pinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Output', 'Database Explorer', 'Files']);
  assert.deepEqual(JSON.parse(first.profileStorage.get('rocketbrain.workbench.databasePinnedTools')).slice(0, 2),
    ['workbench.view.extension.rocketbrain-query-panel', 'workbench.view.extension.rocketbrain-database']);
  assert.equal(first.root.children.some(child => child.className === 'rb-tool-drop-overlay'), false);

  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage: first.profileStorage });
  await flush();
  const restoredPinned = restored.header.children.find(group => group.className === 'rb-database-top-tools').children[0];
  assert.deepEqual(restoredPinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Output', 'Database Explorer', 'Files']);
});

test('DataGrip drops a saved Agent Sessions pin while preserving database tool pins', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.databasePinnedTools', JSON.stringify([
    'rocketbrain.agentSessions.view', 'workbench.view.extension.rocketbrain-database',
    'workbench.view.extension.rocketbrain-query-panel'
  ])]]);
  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await flush();
  const pinned = restored.header.children.find(group => group.className === 'rb-database-top-tools').children[0];
  assert.deepEqual(pinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Explorer', 'Database Output']);
});

test('turning off the default DataGrip top bar reveals side tools until the user explicitly hides them', async () => {
  const first = createWorkbench('datagrip');
  await flush();
  assert.equal(first.activityBarVisible, false);
  await first.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(first.activityBarVisible, true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.toolWindowBarsExplicit.database'), undefined);
  const restoredDefault = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage: first.profileStorage });
  await flush();
  assert.equal(restoredDefault.activityBarVisible, true, 'restart preserves the default side rail fallback');
  await first.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(first.activityBarVisible, false);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.toolWindowBarsExplicit.database'), 'true');
  await first.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(first.activityBarVisible, false);
  await first.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(first.activityBarVisible, false, 'explicit side rail hiding survives another top bar toggle');
  const restoredExplicit = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage: first.profileStorage });
  await flush();
  assert.equal(restoredExplicit.activityBarVisible, false);
});

test('IDEA and DataGrip remember their own side tool bar state across mode switches', async () => {
  const workbench = createWorkbench('datagrip');
  const { button, commands, profileStorage } = workbench;
  await flush();
  assert.equal(workbench.activityBarVisible, false, 'DataGrip starts with its header bar and no side bar');
  assert.equal(profileStorage.get('rocketbrain.workbench.singleToolWindowBar'), undefined);
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, true, 'IDEA shows its side tool bar by default');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, false);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(workbench.activityBarVisible, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.database'), 'false');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, true);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(workbench.activityBarVisible, false);
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), 'true');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, true);
  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage });
  await flush();
  assert.equal(restored.activityBarVisible, true);
});

test('IDEA right Database Explorer opens its tree, closes, and restores independently of DataGrip', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  const explorerView = manifest.contributes.views['rocketbrain-database']
    .find(view => view.id === 'rocketbrain.databases');
  assert.equal(explorerView.when, undefined, 'the shared tree must be available in IDEA mode');

  const opened = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    beforeOpenViewContainer(id, focus) { if (id === 'workbench.view.extension.rocketbrain-database') opened.push(focus); },
  });
  await flush();
  const explorer = workbench.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer');
  assert.deepEqual(workbench.javaRightTools.children.map(child => child.attributes.get('aria-label')),
    ['Notifications', 'Hierarchy', 'Evaluate JSONPath', 'Module Dependencies', 'Coverage', 'Database Explorer', 'Maven', 'Gradle']);
  // Hierarchy, Evaluate JSONPath, Module Dependencies and Coverage have no button before they were opened.
  assert.deepEqual(workbench.javaRightTools.children.slice(1, 4).map(child => child.hidden), [true, true, true]);
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(workbench.visible.has(2), false);
  explorer.click(); await flush();
  assert.equal(opened.at(-1), true, 'the button focuses the actual view container');
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(explorer.attributes.get('aria-pressed'), 'true');
  explorer.click(); await flush();
  assert.equal(workbench.visible.has(2), false);
  assert.equal(explorer.attributes.get('aria-pressed'), 'false');
  explorer.click(); await flush();

  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database'), 0);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(workbench.javaRightTools.hidden, true);
  workbench.button('Java Mode').click(); await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(explorer.attributes.get('aria-pressed'), 'true');

  const restarted = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage: workbench.profileStorage });
  await flush();
  assert.equal(restarted.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(restarted.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(restarted.visible.get(0), 'workbench.view.extension.rocketbrain');
});

const explorerOptions = { groups: [{ title: 'View in Groups', rows: [{ label: 'Schema Objects', id: 'groupSchemaObjects', value: true }, null, { label: 'Sort Folders and Data Sources', id: 'sortSources', value: false }] },
  { title: 'Show Elements', rows: [{ label: 'Virtual Objects', id: null, value: true }] }], kinds: [{ kind: 'table', label: 'Table', shown: true }, { kind: 'view', label: 'View', shown: false }] };
const optionRows = menu => menu.children.map(row => row.attributes.get('role') === 'separator' ? '-' : row.textContent);

test('IDEA right Database Explorer opens View Options in its toolbar menu', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    auxiliaryPaneTitles: ['Database Explorer'], databaseViewOptionsAction: true,
    externalCommands: { 'rocketbrain.schemaCatalog.viewOptions': request => { assert.equal(request.operation, 'snapshot'); return structuredClone(explorerOptions); } },
  });
  await flush();
  workbench.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer').click();
  await flush();
  const pane = workbench.part('workbench.parts.auxiliarybar')
    .querySelectorAll('.monaco-pane-view .pane-header')[0];
  assert.equal(pane.classList.contains('rb-database-explorer-header'), true);
  const action = pane.children.find(child => child.className === 'actions').children[0];
  let intercepted = false;
  pane.listeners.get('click')({ target: action, preventDefault() { intercepted = true; },
    stopImmediatePropagation() {} });
  await flush(); await flush();
  assert.equal(intercepted, true);
  const menu = workbench.root.children.find(child => child.attributes?.get('aria-label') === 'Database Explorer View Options');
  assert.deepEqual(optionRows(menu), ['Filter', '-', 'View in Groups', 'Schema Objects', '-', 'Sort Folders and Data Sources', '-', 'Show Elements', 'Virtual Objects']);
});

test('a pre-right-rail default Java profile migrates Database Explorer without changing a custom layout', async () => {
  const oldDefault = new Map([
    ['rocketbrain.workbench.layout.java', 'default'],
    ['rocketbrain.workbench.layoutState.java', ''],
  ]);
  const previousDefault = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']],
    { profileStorage: oldDefault, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(previousDefault.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(oldDefault.get('rocketbrain.workbench.layout.java'), 'default');
  previousDefault.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer').click();
  await flush();
  assert.equal(previousDefault.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(previousDefault.visible.get(0), 'workbench.view.extension.rocketbrain');

  const customStorage = new Map([['rocketbrain.workbench.layout.java', 'custom']]);
  const previousCustom = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']],
    { profileStorage: customStorage, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(previousCustom.kinds.get('workbench.view.extension.rocketbrain-database'), 0);
  assert.equal(customStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('a reopened Java default hides a Code OSS-restored Database pane while preserving user-opened panes', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.layout.java', 'default']]);
  const restored = [
    [0, 'workbench.view.extension.rocketbrain'],
    [2, 'workbench.view.extension.rocketbrain-database'],
  ];
  const defaultJava = createWorkbench('intellij', false, 1, restored, { profileStorage });
  await flush();
  assert.equal(defaultJava.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(defaultJava.visible.has(2), false, 'the default IDEA right rail starts collapsed');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'default');
  defaultJava.button('Database Mode').click(); await flush();
  assert.equal(defaultJava.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(defaultJava.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');

  const chosenJava = createWorkbench('intellij');
  await flush();
  chosenJava.button('Database Explorer').click(); await flush();
  assert.equal(chosenJava.profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  const reopened = createWorkbench('intellij', false, 1, restored,
    { profileStorage: chosenJava.profileStorage });
  await flush();
  assert.equal(reopened.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(reopened.profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('a named Database project opens Files opposite Explorer and preserves customized dock widths across modes and restart', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { workbenchWidth: 1366 });
  const { button, partSizes, profileStorage, visible } = workbench;
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 455);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  // DataGrip gives Files a quarter of the window and Database Explorer a third.
  assert.equal(partSizes.get('workbench.parts.auxiliarybar').width, 342);
  assert.equal(workbench.viewExpanded.get('rocketbrain.dbFiles'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  button('Files').listeners.get('click')();
  await flush();
  assert.equal(visible.has(2), false);
  button('Files').listeners.get('click')();
  await flush();
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(workbench.viewExpanded.get('rocketbrain.dbFiles'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  partSizes.set('workbench.parts.sidebar', { width: 520, height: 800 });
  partSizes.set('workbench.parts.auxiliarybar', { width: 360, height: 800 });
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(visible.has(2), false, 'Java does not inherit the DataGrip Files tool window');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 520);
  assert.equal(partSizes.get('workbench.parts.auxiliarybar').width, 360);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database'],
      [2, 'workbench.view.extension.rocketbrain-database-files']],
    { profileStorage, workbenchWidth: 1366 });
  await flush();
  assert.equal(restored.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 520);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(restored.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(restored.partSizes.get('workbench.parts.auxiliarybar').width, 342);
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 455);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');

  const defaultAfterRestart = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database'],
      [2, 'workbench.view.extension.rocketbrain-database-files']],
    { profileStorage, workbenchWidth: 1366, initialSideBarWidth: 455,
      initialAuxiliaryWidth: 342, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(defaultAfterRestart.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(defaultAfterRestart.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
});

test('an older default with Files closed opens the named project layout while a folderless window keeps its default', async () => {
  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.database', 'default'],
    ['rocketbrain.workbench.defaultSideBarWidth.database', '480'],
  ]);
  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']],
    { profileStorage, initialSideBarWidth: 480, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(restored.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  const folderless = createWorkbench('datagrip', false, 0);
  await flush();
  assert.equal(folderless.visible.has(2), false);
  await folderless.commands.executeCommand('rocketbrain.desktop.focusFilesTool');
  assert.equal(folderless.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
});

test('DataGrip keeps a persisted custom hidden Files pane even when Code OSS restores it open', async () => {
  const chosen = createWorkbench('datagrip');
  await flush();
  chosen.button('Files').click(); await flush();
  assert.equal(chosen.profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  assert.equal(chosen.visible.has(2), false);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database'],
      [2, 'workbench.view.extension.rocketbrain-database-files']],
    { profileStorage: chosen.profileStorage, initialFilesLocation: 2 });
  await flush();
  assert.equal(restored.visible.has(2), false);
  assert.equal(restored.profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
});

test('DataGrip Files and Alt+4 open its own tree in the right dock and restore native Explorer in Java', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusFilesTool');
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database-files'), 2);
  assert.equal(workbench.kinds.get('workbench.view.explorer'), 0);
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.dbFiles'));
  assert.equal(workbench.viewExpanded.get('rocketbrain.dbFiles'), true);
  assert.equal(workbench.viewExpanded.get('workbench.explorer.fileView'), true);
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(workbench.kinds.get('workbench.view.explorer'), 0);
  assert.equal(workbench.viewExpanded.get('workbench.explorer.fileView'), true);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
});

test('Alt+4 focuses Files at the user-chosen position after moving it to the bottom', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const id = 'workbench.view.extension.rocketbrain-database-files';
  workbench.button('Files').listeners.get('contextmenu')({
    clientX: 60, clientY: 10, preventDefault() {}, stopPropagation() {},
  });
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const move = menu.children.find(child => child.children[0]?.textContent === 'Move to');
  move.children[0].listeners.get('mouseenter')();
  move.children[1].children.find(child => child.attributes.get('aria-label') === 'Bottom').click();
  await flush();
  assert.equal(workbench.visible.get(1), id);
  workbench.button('Files').click();
  await flush();
  assert.equal(workbench.visible.has(1), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.focusFilesTool');
  assert.equal(workbench.visible.get(1), id);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('Database Output starts hidden and stays hidden through mode switches and a restored profile', async () => {
  const { button, visible, profileStorage } = createWorkbench('datagrip');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.equal(visible.has(1), false);

  await click('Database Output');
  assert.equal(visible.get(1), 'workbench.view.extension.rocketbrain-query-panel');
  await click('Database Output');
  assert.equal(visible.has(1), false);
  await click('Java Mode');
  assert.equal(visible.has(1), false);
  await click('Database Mode');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.has(1), false);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage });
  await flush();
  assert.equal(restored.visible.has(1), false);
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('a fresh Database Output gets a readable height once and keeps stored panel sizes', async () => {
  const shownPanelHeights = [];
  let fresh;
  fresh = createWorkbench('datagrip', false, 1, [], { beforeOpenViewContainer(id) {
    if (id === 'workbench.view.extension.rocketbrain-query-panel' && shownPanelHeights.length === 0) {
      fresh.partSizes.set('workbench.parts.panel', { width: 900, height: 200 });
      shownPanelHeights.push(200);
    }
  } });
  await flush();
  assert.equal(fresh.partSizes.get('workbench.parts.panel').height, 240);
  fresh.button('Files').click();
  await flush();
  assert.equal(fresh.profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  fresh.button('Database Output').click();
  await flush();
  assert.deepEqual(shownPanelHeights, [200]);
  assert.equal(fresh.partSizes.get('workbench.parts.panel').height, 297);
  fresh.button('Database Output').click();
  await flush();
  fresh.partSizes.set('workbench.parts.panel', { width: 900, height: 360 });
  fresh.button('Database Output').click();
  await flush();
  assert.equal(fresh.partSizes.get('workbench.parts.panel').height, 360);

  const adjustedBeforeResult = createWorkbench('datagrip');
  await flush();
  adjustedBeforeResult.partSizes.set('workbench.parts.panel', { width: 900, height: 520 });
  adjustedBeforeResult.button('Database Output').click();
  await flush();
  assert.equal(adjustedBeforeResult.partSizes.get('workbench.parts.panel').height, 520);

  const saved = createWorkbench('datagrip', false, 1, [], { profileStorage: new Map([
    ['rocketbrain.workbench.firstRunComplete.v1', 'true'],
    ['rocketbrain.workbench.layout.database', 'default']
  ]) });
  await flush();
  saved.partSizes.set('workbench.parts.panel', { width: 900, height: 315 });
  saved.button('Database Output').click();
  await flush();
  assert.equal(saved.partSizes.get('workbench.parts.panel').height, 315);
});

test('a tool window moved through View keeps its chosen location when modes change', async () => {
  const { button, kinds, profileStorage } = createWorkbench('datagrip');
  await flush();
  kinds.set('workbench.view.extension.rocketbrain-database-files', 0);
  button('Java Mode').listeners.get('click')();
  await flush();
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain-database-files'), 0);
});

test('a tool button context menu moves only its own container or view and Escape closes it', async () => {
  const workbench = createWorkbench('intellij');
  const { button, documentListeners, events, kinds, moveCalls, profileStorage, root } = workbench;
  await flush();
  const popup = () => root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const open = label => button(label).listeners.get('contextmenu')({
    clientX: 24, clientY: 80, preventDefault() {}, stopPropagation() {},
  });
  const choose = destination => {
    const row = popup().children.find(child => child.children[0]?.textContent === 'Move to');
    row.children[0].listeners.get('mouseenter')();
    row.children[1].children.find(item => item.textContent === destination)
      .listeners.get('click')();
  };

  open('Project');
  assert.equal(popup().attributes.get('aria-label'), 'Project tool window');
  assert.deepEqual(popup().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent),
    ['Hide', '-', 'Move to', '-', 'Show Tool Window Names']);
  assert.deepEqual(popup().children.find(child => child.children[0]?.textContent === 'Move to')
    .children[1].children.map(item => item.textContent),
    ['Left Top', 'Left Bottom', 'Bottom Left', 'Bottom Right', 'Right Bottom', 'Right Top']);
  // The tool window bar button menu shows no shortcuts, and Show Tool Window Names toggles the names.
  const names = popup().children.find(child => child.children[0]?.textContent === 'Show Tool Window Names').children[0];
  assert.equal(popup().children.find(child => child.children[0]?.textContent === 'Hide').children[0].attributes.has('aria-keyshortcuts'), false);
  assert.deepEqual([!!names.disabled, names.attributes.get('role'), names.attributes.get('aria-checked')], [false, 'menuitemcheckbox', 'false']);
  names.click();
  await flush();
  assert.equal(popup(), undefined);
  assert.ok(events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.desktop.toggleToolWindowNames'));
  open('Project');
  choose('Right Top');
  await flush();
  assert.equal(popup(), undefined);
  assert.deepEqual(moveCalls.at(-1), ['container', 'workbench.view.extension.rocketbrain', 2]);
  assert.equal(kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  assert.ok(events.some(event => event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain'));

  open('Structure');
  choose('Bottom Left');
  await flush();
  assert.deepEqual(moveCalls.at(-1), ['view', 'outline', 1]);
  assert.ok(events.some(event => event[0] === 'panel-position' && event[1] === 2));
  assert.equal(kinds.get('workbench.view.debug'), 1);

  button('Structure').listeners.get('keydown')({ key: 'ContextMenu',
    preventDefault() {}, stopPropagation() {} });
  assert.ok(popup());
  documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);
  assert.equal(documentListeners.has('keydown'), false);
});

test('the active tool header exposes its own Options menu and saves a move immediately', async () => {
  const workbench = createWorkbench('intellij');
  const { button, kinds, moveCalls, profileStorage, root, toolHeader } = workbench;
  await flush();
  const title = toolHeader('sidebar');
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  assert.equal(options.hidden, false);
  assert.equal(options.attributes.get('aria-label'), 'Options for Project');

  options.listeners.get('click')({ stopPropagation() {} });
  let popup = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(popup.attributes.get('aria-label'), 'Project tool window');
  const move = popup.children.find(child => child.children[0]?.textContent === 'Move to');
  move.children[0].listeners.get('mouseenter')();
  move.children[1].children.find(item => item.textContent === 'Right Top').listeners.get('click')();
  await flush();
  assert.deepEqual(moveCalls.at(-1), ['container', 'workbench.view.extension.rocketbrain', 2]);
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java'))
    .locations['workbench.view.extension.rocketbrain'], 2);

  const label = title.children[0];
  let intercepted = false;
  title.listeners.get('contextmenu')({ target: label, clientX: 35, clientY: 62,
    preventDefault() { intercepted = true; }, stopImmediatePropagation() {} });
  assert.equal(intercepted, false, 'a hidden header must not claim the native context menu');
  assert.equal(options.hidden, true);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(options.attributes.get('aria-label'), 'Options for Database Explorer');
  assert.equal(options.hidden, false);
  title.listeners.get('contextmenu')({ target: label, clientX: 35, clientY: 62,
    preventDefault() { intercepted = true; }, stopImmediatePropagation() {} });
  assert.equal(intercepted, true);
  popup = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(popup.attributes.get('aria-label'), 'Database Explorer tool window');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain-database'), 0);
});

test('DataGrip Explorer keeps one visible title while retaining its view action row', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer', 'Schema Catalog'],
  });
  await flush();
  const host = workbench.part('workbench.parts.sidebar');
  const [explorerHeader, catalogHeader] = host.querySelectorAll('.monaco-pane-view .pane-header');
  assert.equal(host.classList.contains('rb-single-database-explorer'), true);
  assert.equal(explorerHeader.classList.contains('rb-database-explorer-header'), true);
  assert.equal(catalogHeader.classList.contains('rb-database-explorer-header'), false);
  assert.equal(workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options')).attributes.get('aria-label'),
  'Options for Database Explorer');
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(host.classList.contains('rb-single-database-explorer'), false);
  assert.equal(explorerHeader.classList.contains('rb-database-explorer-header'), false);
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(explorerHeader.classList.contains('rb-database-explorer-header'), true);
});

test('a row of View Options changes its option and one without an effect is disabled', async () => {
  const calls = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'], databaseViewOptionsAction: true,
    externalCommands: { 'rocketbrain.schemaCatalog.viewOptions': request => { calls.push(request); return request.operation === 'snapshot' ? structuredClone(explorerOptions) : request.value; } },
  });
  await flush();
  const pane = workbench.part('workbench.parts.sidebar').querySelectorAll('.monaco-pane-view .pane-header')[0];
  const action = pane.children.find(child => child.className === 'actions').children[0];
  const open = async () => { pane.listeners.get('click')({ target: action, preventDefault() {}, stopImmediatePropagation() {} }); await flush(); await flush();
    return workbench.root.children.find(child => child.attributes?.get('aria-label') === 'Database Explorer View Options'); };
  const menu = await open(), row = title => menu.children.find(child => child.textContent === title);
  assert.deepEqual(['Schema Objects', 'Sort Folders and Data Sources', 'Virtual Objects'].map(title => [row(title).attributes.get('aria-checked'), row(title).disabled === true]), [['true', false], ['false', false], ['true', true]]);
  row('Sort Folders and Data Sources').listeners.get('click')();
  await flush(); await flush();
  assert.deepEqual(structuredClone(calls.at(-1)), { operation: 'set', id: 'sortSources', value: true });
  assert.equal(menu.parentElement, undefined);
});

test('the editor tab strip ends with one ⋮ that opens the recorded tab rows', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'workbench.action.closeUnmodifiedEditors': () => calls.push('unmodified'),
    'rocketbrain.desktop.searchEverywhereDialog': input => calls.push(['files', input]),
  } });
  await flush();
  for (const item of [
    { group: 'navigation', order: 1, command: { id: 'workbench.action.splitEditor', title: 'Split Editor Right' } },
    { group: '1_close', order: 1, command: { id: 'workbench.action.closeAllEditors', title: 'Close All' } },
    { group: 'navigation', order: 1, command: { id: 'rocketbrain.jdbc.run', title: 'Run Console' } },
    { group: 'rocketbrainSql', order: 1, submenu: { id: 'rocketbrain.sql.queryMenu' }, title: 'Query' },
    { group: 'navigation', order: 1, when: { serialize: () => 'textCompareEditorVisible' },
      command: { id: 'workbench.action.compareEditor.nextChange', title: 'Next Change' } },
    { group: 'navigation', order: 1, when: { serialize: () => 'resourceScheme == vscode-userdata && !isInDiffEditor' },
      command: { id: '_workbench.openUserSettingsEditor', title: 'Open Settings (UI)' } },
  ]) workbench.menuRegistry.appendMenuItem('editor-title', item);
  assert.deepEqual(workbench.menuRegistry.getMenuItems('editor-title').map(item => item.command?.title ?? item.title),
    ['Run Console', 'Next Change', 'Recent Files, Tab Actions, and More']);
  const more = workbench.menuRegistry.getMenuItems('editor-title').at(-1);
  assert.equal(more.command.icon.id, 'kebab-vertical');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const menu = () => descendants(workbench.root).find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu');
  await workbench.commands.executeCommand(more.command.id);
  assert.equal(menu().attributes.get('aria-label'), 'Recent Files, Tab Actions, and More');
  assert.deepEqual(menu().children.map(row => row.attributes.get('role') === 'separator' ? '-'
    : [row.textContent, row.attributes.get('aria-keyshortcuts') ?? '', row.disabled ? 'off' : ''].join('|')), [
    'Recent Files|Ctrl+E|', 'Recent Locations|Ctrl+Shift+E|', 'Go to File…|Ctrl+Shift+N|', '-',
    'Close All Tabs||', 'Close Unmodified Tabs||', '-', 'Bookmark Open Tabs…||off', '-', 'Configure Editor Tabs…||']);
  menu().children.find(row => row.textContent === 'Close Unmodified Tabs').click(); await flush();
  assert.equal(menu(), undefined);
  await workbench.commands.executeCommand(more.command.id);
  menu().children.find(row => row.textContent === 'Go to File…').click(); await flush();
  assert.equal(JSON.stringify(calls), JSON.stringify(['unmodified', ['files', { tab: 'files' }]]));
});

test('Project header menu follows the recorded IntelliJ IDEA rows', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const title = workbench.toolHeader('sidebar');
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60,
    preventDefault() {}, stopImmediatePropagation() {} });
  assert.deepEqual(menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent),
    ['Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Views', '-',
      'Behavior', 'Appearance', 'Sort By', 'Edit Scopes…', '-', 'Speed Search', '-', 'Group Tabs', 'View Mode', 'Move to',
      'Resize', '-', 'Remove from Sidebar', '-', 'Hide', '-', 'Help']);
  const entry = text => menu().children.find(row => row.children[0]?.textContent === text).children[0];
  // The header shows the recorded shortcuts.
  assert.deepEqual(['Select Next Tab', 'Select Previous Tab', 'Show List of Views', 'Speed Search', 'Hide']
    .map(text => entry(text).attributes.get('aria-keyshortcuts')), ['Alt+Right', 'Alt+Left', 'Alt+Down', 'Ctrl+F or any symbol', 'Shift+Escape']);
  const resize = menu().children.find(row => row.children[0]?.textContent === 'Resize').children[1].children;
  const maximize = resize.find(item => item.textContent === 'Maximize Tool Window');
  assert.deepEqual([maximize.attributes.get('aria-keyshortcuts'), !!maximize.disabled], ['Ctrl+Shift+Quote', false],
    'the left tool window takes the editor\'s width');
  // Select Next Tab, Select Previous Tab and Show List of Views switch the Project view.
  for (const [text, command] of [['Select Next Tab', 'rocketbrain.project.nextView'],
    ['Select Previous Tab', 'rocketbrain.project.previousView'], ['Show List of Views', 'rocketbrain.desktop.showProjectViewList']]) {
    title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60,
      preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(!!entry(text).disabled, false);
    entry(text).click();
    await flush();
    assert.equal(menu(), undefined, text + ' closes the menu');
    assert.deepEqual(workbench.events.filter(event => event[0] === 'command').at(-1), ['command', command]);
  }
  title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60,
    preventDefault() {}, stopImmediatePropagation() {} });
  const hide = entry('Hide');
  assert.equal(hide.disabled, false, 'the header can hide its own tool window');
  hide.click();
  await flush();
  assert.equal(menu(), undefined);
});

test('DataGrip Explorer Options and header menus follow the recorded DataGrip rows', async () => {
  const first = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'],
  });
  await flush();
  const title = first.toolHeader('sidebar');
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  const menu = () => first.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
  options.listeners.get('click')({ stopPropagation() {} });
  assert.deepEqual(rows(), ['Autoscroll from Editor', '-', 'Show Query Console Toolbar', '-', 'Speed Search', '-',
    'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar', '-', 'Help']);
  assert.equal(menu().children[0].children[0].disabled, true, 'a recorded row without a Rocketbrain action is disabled');
  first.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60,
    preventDefault() {}, stopImmediatePropagation() {} });
  assert.deepEqual(rows(), ['Speed Search', '-', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar', '-',
    'Hide', '-', 'Help']);
});

test('the Git window has a menu for its header, for a tab that can be closed and for the Log tab', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode);
    await flush();
    const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
    const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
    const entry = text => { const row = menu().children.find(row => (row.children[0] ?? row).textContent === text); return row.children[0] ?? row; };
    if (mode === 'intellij') workbench.button('Version Control').click();
    else {
      workbench.button('More Database Tool Windows').listeners.get('click')();
      await flush();
      workbench.root.children.find(child => child.className.includes('rb-more-tool-windows-menu')).children.find(item => item.attributes.get('aria-label') === 'Version Control').listeners.get('click')({ target: {} });
    }
    await flush();
    const title = workbench.toolHeader('panel'), strip = title.children.find(child => child.className.includes('rb-gitw-tabs'));
    const [log, console_] = strip.children, common = ['Speed Search', '-', 'Close All', 'Group Tabs', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar'];
    const open = tab => title.listeners.get('contextmenu')({ target: tab ? { closest: selector => selector === '.rb-terminal-tab' ? { querySelector: () => tab.children.find(child => child.tag === 'button') ?? null } : null } : title,
      clientX: 120, clientY: 400, preventDefault() {}, stopImmediatePropagation() {} });
    title.children.find(child => child.className.includes('rb-tool-header-options')).click();
    assert.deepEqual(rows(), common);
    open();
    assert.deepEqual(rows(), [...common, '-', 'Hide']);
    open(log);
    assert.deepEqual(rows(), ['Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs', '-', ...common, '-', 'Hide']);
    open(console_);
    assert.deepEqual(rows(), ['Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Pin Tab', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs', '-', ...common, '-', 'Hide']);
    assert.deepEqual(['Close Tab', 'Pin Tab', 'Show List of Tabs', 'Group Tabs', 'Speed Search'].map(text => !!entry(text).disabled), [false, true, false, true, false]);
    entry('Select Next Tab').click();
    await flush();
    assert.deepEqual(workbench.events.filter(event => event[0] === 'command').at(-1), ['command', 'rocketbrain.desktop.gitTab.next']);
  }
});

test('Terminal, Structure and DataGrip Files menus follow their recorded rows', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Structure'] });
  await flush();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
  const entry = text => {
    const row = menu().children.find(row => (row.children[0] ?? row).textContent === text);
    return row.children[0] ?? row;
  };
  const submenu = text => menu().children.find(row => row.children[0]?.textContent === text).children[1].children;
  const lastCommand = () => workbench.events.filter(event => event[0] === 'command').at(-1);
  const open = (part, point) => {
    const title = workbench.toolHeader(part);
    if (point) title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 400, preventDefault() {}, stopImmediatePropagation() {} });
    else title.children.find(child => child.className.includes('rb-tool-header-options')).click();
  };
  workbench.button('Terminal').click();
  await flush();
  // The terminal header is its tab.
  open('panel', true);
  assert.deepEqual(rows(), ['Rename Session', 'Open as Editor Tab', '-', 'Close Tab', 'Close All Tabs', 'Close Other Tabs', '-',
    'Split Right', 'Split Down', '-', 'Select Next Tab', 'Select Previous Tab']);
  assert.deepEqual(['Open as Editor Tab', 'Close Tab'].map(text => entry(text).attributes.get('aria-keyshortcuts')),
    ['Alt+Shift+Enter', 'Ctrl+Shift+F4']);
  assert.deepEqual(['Close Other Tabs', 'Split Down'].map(text => entry(text).disabled), [true, true],
    'Code OSS has no action for these rows');
  for (const [text, command] of [['Rename Session', 'rename'], ['Open as Editor Tab', 'moveToEditor'], ['Close Tab', 'kill'],
    ['Close All Tabs', 'killAll'], ['Split Right', 'split'], ['Select Next Tab', 'focusNext'], ['Select Previous Tab', 'focusPrevious']]) {
    open('panel', true);
    entry(text).click();
    await flush();
    assert.equal(menu(), undefined, text + ' closes the menu');
    assert.deepEqual(lastCommand(), ['command', 'workbench.action.terminal.' + command]);
  }
  open('panel');
  assert.deepEqual(rows(), ['Terminal Engine', 'Settings', '-', 'Close All', 'View Mode', 'Move to', 'Resize', '-',
    'Remove from Sidebar', '-', 'Hide']);
  assert.deepEqual(submenu('Resize').map(item => [item.textContent, !!item.disabled]), [['Stretch to Left', true],
    ['Stretch to Right', true], ['Stretch to Top', false], ['Stretch to Bottom', false], ['Maximize Tool Window', false]]);
  submenu('Resize').at(-1).click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.desktop.toggleMaximizedPanel']);
  workbench.button('Structure').click();
  await flush();
  // Structure opens below Project; its pane header is its tool window header.
  const structureHeader = workbench.part('workbench.parts.sidebar').querySelectorAll('.monaco-pane-view .pane-header')
    .find(item => item.children[0].textContent === 'Structure');
  const structure = point => structureHeader.listeners.get(point ? 'contextmenu' : 'click')({
    target: point ? structureHeader : structureHeader.children.find(child => child.className.includes('rb-left-bottom-options')),
    clientX: 120, clientY: 400, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  structure(true);
  assert.deepEqual(rows(), ['Expand All', 'Collapse All', '-', 'Navigate with Single Click', 'Always Select Opened Element', '-',
    'Speed Search', '-', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar', '-', 'Hide']);
  assert.deepEqual(['Expand All', 'Collapse All'].map(text => entry(text).attributes.get('aria-keyshortcuts')),
    ['Ctrl+NumPad +', 'Ctrl+NumPad -']);
  entry('Collapse All').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'outline.collapse']);
  // Speed Search focuses the Structure tool window, then opens its tree's find box.
  structure(true);
  const start = workbench.events.length;
  entry('Speed Search').click();
  await flush();
  const actions = workbench.events.slice(start);
  const focus = actions.findIndex(event => event[0].startsWith('open-'));
  assert.ok(focus >= 0 && actions.findIndex(event => event[0] === 'command' && event[1] === 'list.find') > focus);
  structure();
  assert.equal(rows().includes('Hide'), false, 'the Options button has no Hide row');
  // A tool window that was not recorded keeps the Rocketbrain rows.
  workbench.button('TODO').click();
  await flush();
  open('panel', true);
  assert.deepEqual(rows(), ['Move to', 'Hide']);

  const database = createWorkbench('datagrip', false, 1, [], { sidebarPaneTitles: ['Database Explorer'] });
  await flush();
  // Files opens with Database mode.
  assert.equal(database.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  const files = database.toolHeader('auxiliarybar');
  files.children.find(child => child.className.includes('rb-tool-header-options')).click();
  const filesMenu = database.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.deepEqual(filesMenu.children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent),
    ['Behavior', 'Appearance', 'Sort By', 'Edit Scopes…', '-', 'Speed Search', '-', 'Group Tabs', 'View Mode', 'Move to', 'Resize', '-',
      'Remove from Sidebar', '-', 'Help']);
});

test('empty DataGrip Explorer replaces tree rows with grouped quick actions and restores the live tree', async () => {
  const errors = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'],
    onNotificationError: error => errors.push(error),
  });
  await flush();
  const host = workbench.nativeDatabaseTreeContainer;
  assert.equal(host.querySelector('.rb-database-quick-start'), undefined);
  workbench.updateContext('rocketbrain.databaseQuickStart', true);
  await flush();
  const quick = host.querySelector('.rb-database-quick-start');
  assert.ok(quick);
  assert.equal(host.classList.contains('rb-database-quick-start-host'), true);
  assert.deepEqual(quick.children.map(group => [group.children[0].textContent,
    ...group.children.slice(1).map(button => button.attributes.get('aria-label'))]), [
    ['Create Data Source', 'PostgreSQL', 'MySQL', 'Microsoft SQL Server', 'All Data Sources'],
    ['Connect to Cloud Provider', 'Google Cloud', 'AWS', 'Azure Cloud Explorer'],
    ['Explore Demo Databases', 'Demo PostgreSQL', 'Demo MySQL', 'Demo SQLite'],
  ]);
  assert.equal(quick.children[1].children[1].disabled, true);
  assert.equal(quick.children[2].children[1].disabled, true);
  assert.equal(quick.children[2].children.at(-1).disabled, false);
  quick.children[0].children[1].click();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.desktop.dataSourcesDialog' && event[2]?.engine === 'PostgreSQL'));
  assert.match(String(errors.at(-1)), /Data Sources and Drivers is unavailable/);
  quick.children[0].children.at(-1).click();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.desktop.allDataSourcesMenu'));
  workbench.updateContext('rocketbrain.databaseQuickStart', false);
  await flush();
  assert.equal(host.querySelector('.rb-database-quick-start'), undefined);
  assert.equal(host.classList.contains('rb-database-quick-start-host'), false);
  workbench.updateContext('rocketbrain.databaseQuickStart', true);
  await flush();
  assert.equal(host.querySelector('.rb-database-quick-start'), quick);
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(host.querySelector('.rb-database-quick-start'), undefined);
});

test('Project Group Tabs switches the header selector to real view tabs and restores the choice', async () => {
  const selections = [];
  const externalCommands = {
    'rocketbrain.project.getView': () => 'packages',
    'rocketbrain.project.selectView': id => { selections.push(id); return id; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  await flush();
  const title = workbench.toolHeader('sidebar');
  const switcher = title.children.find(child => child.className === 'rb-project-view-switcher');
  assert.ok(switcher);
  assert.equal(title.classList.contains('rb-project-view-header'), true);
  assert.equal(switcher.children[0].textContent, 'Packages');
  assert.equal(switcher.children[0].hidden, false);
  assert.equal(switcher.children[1].hidden, true);
  const list = () => workbench.root.children.find(child => child.className === 'rb-project-view-list');
  // Show List of Views opens the list under the view selector while Group Tabs is on, and a second call closes it.
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showProjectViewList'), true);
  assert.deepEqual(list().children.map(child => [child.textContent, child.attributes.get('aria-checked')]),
    [['Project', 'false'], ['Packages', 'true'], ['Project Files', 'false'], ['Production', 'false'], ['Tests', 'false'],
      ['Markdown', 'false'], ['Open Files', 'false'], ['Scratches and Consoles', 'false']]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showProjectViewList'), true);
  assert.equal(list(), undefined);
  switcher.children[0].click();
  assert.deepEqual(list().children.map(child => child.textContent),
    ['Project', 'Packages', 'Project Files', 'Production', 'Tests', 'Markdown', 'Open Files', 'Scratches and Consoles']);
  list().children[2].click();
  await flush();
  assert.deepEqual(selections, ['projectFiles']);
  assert.equal(switcher.children[0].textContent, 'Project Files');
  assert.equal(list(), undefined);

  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const groupTabs = () => menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0];
  assert.equal(groupTabs().attributes.get('aria-checked'), 'true');
  groupTabs().click();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectGroupTabs.v1'), 'false');
  assert.equal(workbench.contextValue('rocketbrain.project.groupTabs'), false);
  assert.equal(switcher.children[0].hidden, true);
  assert.equal(switcher.children[1].hidden, false);
  assert.deepEqual(switcher.children[1].children.map(child => child.attributes.get('aria-selected')),
    ['false', 'false', 'true', 'false', 'false', 'false', 'false', 'false']);
  switcher.children[1].children[6].click();
  await flush();
  assert.deepEqual(selections, ['projectFiles', 'openFiles']);
  assert.equal(switcher.children[1].children[6].attributes.get('aria-selected'), 'true');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showProjectViewList'), true);
  assert.equal(list().children[6].attributes.get('aria-checked'), 'true');
  list().children[0].click();
  await flush();
  assert.equal(switcher.children[1].children[0].attributes.get('aria-selected'), 'true');
  await workbench.commands.executeCommand('rocketbrain.desktop.projectViewChanged', 'packages');
  assert.equal(switcher.children[1].children[1].attributes.get('aria-selected'), 'true');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectViewChanged', 'foreign'), false);
  assert.equal(switcher.children[1].children[1].attributes.get('aria-selected'), 'true');

  const restarted = createWorkbench('intellij', false, 1, [], {
    profileStorage: workbench.profileStorage, externalCommands,
  });
  await flush();
  if (!restarted.visible.has(0)) { restarted.button('Project').click(); await flush(); }
  const restored = restarted.toolHeader('sidebar').children.find(child => child.className === 'rb-project-view-switcher');
  assert.equal(restored.children[1].hidden, false);
  assert.equal(restarted.contextValue('rocketbrain.project.groupTabs'), false);
  assert.equal(restored.children[1].children[1].attributes.get('aria-selected'), 'true');
  restarted.button('Database Mode').click();
  await flush();
  assert.equal(restored.hidden, true);
  assert.equal(restarted.toolHeader('sidebar').classList.contains('rb-project-view-header'), false);
});

test('detached Project keeps the same Group Tabs switcher and view selection', async () => {
  const selections = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.getView': () => 'project',
    'rocketbrain.project.selectView': id => { selections.push(id); return id; },
  } });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0].click();
  options.click();
  menu().children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  const overlay = workbench.root.children.find(child => child.className.includes('rb-project-undock'));
  assert.ok(overlay);
  const switcher = overlay.children[0].children.find(child => child.className === 'rb-project-view-switcher');
  assert.equal(switcher.children[0].hidden, true);
  assert.equal(switcher.children[1].hidden, false);
  switcher.children[1].children[2].click();
  await flush();
  assert.deepEqual(selections, ['projectFiles']);
  assert.equal(switcher.children[1].children[2].attributes.get('aria-selected'), 'true');
});

test('Project Options shows the observed View Mode order and restores dock modes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const modeRow = () => popup().children.find(child => child.children[0]?.textContent === 'View Mode');
  const choices = () => modeRow().children[1].children;
  options.click();
  assert.deepEqual(popup().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent),
    ['Behavior', 'Appearance', 'Sort By', 'Edit Scopes…', '-', 'Speed Search', '-', 'Group Tabs', 'View Mode',
      'Move to', 'Resize', '-', 'Remove from Sidebar', '-', 'Help']);
  modeRow().children[0].listeners.get('mouseenter')();
  assert.equal(modeRow().children[1].hidden, false);
  assert.deepEqual(choices().map(item => item.textContent),
    ['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window']);
  assert.deepEqual(choices().map(item => item.attributes.get('aria-checked')),
    ['true', 'false', 'false', 'false', 'false']);
  assert.deepEqual(choices().map(item => item.disabled), [undefined, undefined, undefined, undefined, undefined]);
  choices()[1].click();
  await flush();
  assert.equal(popup(), undefined);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-unpinned');
  assert.equal(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.layoutState.java')).projectViewMode,
    'dock-unpinned');
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.has(0), false, 'Project closes after focus leaves Dock Unpinned');
  assert.ok(workbench.button('Project'), 'the tool bar retains the Project button');
  const unpinnedProfile = new Map(workbench.profileStorage);
  const restoredUnpinned = createWorkbench('intellij', false, 1, [], { profileStorage: unpinnedProfile });
  await flush(); await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(restoredUnpinned.visible.has(0), false);
  restoredUnpinned.button('Project').click();
  restoredUnpinned.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await flush();
  assert.equal(restoredUnpinned.visible.get(0), 'workbench.view.extension.rocketbrain');
  restoredUnpinned.root.listeners.get('pointerdown')({ target: restoredUnpinned.part('workbench.parts.editor') });
  assert.equal(restoredUnpinned.visible.has(0), false,
    'clicking code hides Dock Unpinned even when editor focus did not change');
  restoredUnpinned.button('Project').click();
  restoredUnpinned.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await flush();
  const restoredUnpinnedOptions = restoredUnpinned.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredUnpinnedOptions.click();
  const restoredUnpinnedPopup = restoredUnpinned.root.children.find(child =>
    child.className === 'rb-tool-window-context-menu');
  assert.equal(restoredUnpinnedPopup.children.find(row => row.children[0]?.textContent === 'View Mode')
    .children[1].children[1].attributes.get('aria-checked'), 'true',
    'the same Project mode remains selected after a profile restart');
  workbench.button('Project').click();
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  options.click();
  modeRow().children[0].listeners.get('mouseenter')();
  assert.equal(choices()[1].attributes.get('aria-checked'), 'true');
  choices()[0].click();
  await flush();
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain',
    'Dock Pinned remains visible when the editor gains focus');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
  const restarted = createWorkbench('intellij', false, 1, [], { profileStorage: workbench.profileStorage });
  await flush();
  const restoredOptions = restarted.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredOptions.click();
  const restoredPopup = restarted.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(restoredPopup.children.find(row => row.children[0]?.textContent === 'View Mode')
    .children[1].children[0].attributes.get('aria-checked'), 'true');
  await restarted.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restarted.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
});

test('Project Options keyboard reaches View Mode, selects a mode, and returns focus on Escape', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const key = name => workbench.documentListeners.get('keydown')({key: name,
    preventDefault() {}, stopPropagation() {}});
  options.click();
  const rows = popup().children;
  assert.equal(workbench.activeElement, rows[0].children[0]);
  for (let index = 0; index < 6; index++) key('ArrowDown');
  const viewMode = rows.find(row => row.children[0]?.textContent === 'View Mode');
  assert.equal(workbench.activeElement, viewMode.children[0]);
  key('ArrowRight');
  assert.equal(viewMode.children[1].hidden, false);
  assert.equal(workbench.activeElement, viewMode.children[1].children[0]);
  key('ArrowDown');
  assert.equal(workbench.activeElement, viewMode.children[1].children[1]);
  key('ArrowLeft');
  assert.equal(viewMode.children[1].hidden, true);
  assert.equal(workbench.activeElement, viewMode.children[0]);
  key('ArrowRight'); key('ArrowDown'); key('Enter');
  await flush();
  assert.equal(popup(), undefined);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-unpinned');
  options.click();
  key('End');
  assert.equal(workbench.activeElement.textContent, 'Help');
  key('ArrowDown');
  assert.equal(workbench.activeElement.textContent, 'Behavior');
  key('ArrowUp');
  assert.equal(workbench.activeElement.textContent, 'Help');
  key('Home');
  assert.equal(workbench.activeElement.textContent, 'Behavior');
  key('Escape');
  assert.equal(popup(), undefined);
  assert.equal(workbench.activeElement, options);
});

test('Project header keeps Behavior, Appearance and Sort By in scoped submenus', async () => {
  const requests = [];
  let state = { viewMode: 'project', groups: {
    behavior: [{ id: 'previewTab', label: 'Enable Preview Tab', kind: 'checkbox', checked: false, enabled: true },
      { id: 'alwaysSelectOpenedFile', label: 'Always Select Opened File', kind: 'checkbox', checked: false, enabled: true }],
    appearance: [{ id: 'fileDetails', label: 'File Details', kind: 'checkbox', checked: false, enabled: true }],
    sortBy: [{ id: 'name', label: 'Name', kind: 'radio', checked: true, enabled: true },
      { id: 'type', label: 'Type', kind: 'radio', checked: false, enabled: true },
      { id: 'foldersOnTop', label: 'Folders Always on Top', kind: 'checkbox', checked: true, enabled: true }],
  } };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.optionState': () => state,
    'rocketbrain.project.applyOption': request => {
      requests.push(request);
      assert.equal(request.expectedViewMode, 'project');
      const current = state.groups[request.group].find(item => item.id === request.id);
      assert.equal(current.checked, request.expectedChecked);
      state = { ...state, groups: { ...state.groups,
        [request.group]: state.groups[request.group].map(item => ({ ...item,
          checked: request.group === 'sortBy' && current.kind === 'radio' && item.kind === 'radio'
            ? item.id === request.id
            : item.id === request.id ? !item.checked : item.checked })) } };
      return state;
    },
  } });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const row = title => popup().children.find(item => item.children[0]?.textContent === title);
  const key = name => workbench.documentListeners.get('keydown')({ key: name,
    preventDefault() {}, stopPropagation() {} });
  options.click(); await flush();
  assert.equal(workbench.activeElement, row('Behavior').children[0]);
  key('ArrowRight');
  assert.equal(row('Behavior').children[1].hidden, false);
  assert.equal(workbench.activeElement.textContent, 'Enable Preview Tab');
  key('ArrowDown');
  assert.equal(workbench.activeElement.textContent, 'Always Select Opened File');
  key('ArrowLeft');
  assert.equal(workbench.activeElement, row('Behavior').children[0]);
  row('Behavior').children[1].children[0].click(); await flush();
  assert.ok(popup(), 'a checkbox change stays in the same Project menu');
  assert.equal(row('Behavior').children[1].children[0].attributes.get('aria-checked'), 'true');
  row('Appearance').children[0].click();
  assert.equal(row('Behavior').children[1].hidden, true);
  assert.equal(row('Appearance').children[1].hidden, false);
  // The recorded Appearance rows lead; those the Project view does not offer stay disabled.
  const appearance = () => row('Appearance').children[1].children;
  assert.deepEqual(appearance().filter(item => item.attributes.get('role') !== 'separator').map(item => [item.textContent, !item.disabled]),
    [['Members', false], ['Excluded Files', false], ['Visibility Icons', false], ['Scratches and Consoles', false], ['File Details', true],
      ['Flatten Modules', false], ['Flatten Packages', false], ['Abbreviate Qualified Names', false], ['Compact Middle Packages', false],
      ['File Nesting…', true], ['Customize Tree Views…', false]]);
  appearance().find(item => item.textContent === 'File Details').click(); await flush();
  assert.equal(appearance().find(item => item.textContent === 'File Details').attributes.get('aria-checked'), 'true');
  row('Sort By').children[0].click();
  // Name, Type, the two disabled Modification Time rows, a separator and Folders Always on Top.
  const sortBy = () => row('Sort By').children[1].children;
  const sortTexts = () => sortBy().map(item => item.attributes.get('role') === 'separator' ? '-' : item.textContent);
  assert.deepEqual(sortTexts(), ['Name', 'Type', 'Modification Time (Newest First)', 'Modification Time (Oldest First)', '-',
    'Folders Always on Top']);
  sortBy()[1].click(); await flush();
  assert.deepEqual(sortBy().map(item => item.attributes.get('aria-checked')),
    ['false', 'true', undefined, undefined, undefined, 'true']);
  sortBy()[5].click(); await flush();
  assert.deepEqual(sortBy().map(item => item.attributes.get('aria-checked')),
    ['false', 'true', undefined, undefined, undefined, 'false']);
  assert.deepEqual(requests.map(request => [request.group, request.id]),
    [['behavior', 'previewTab'], ['appearance', 'fileDetails'], ['sortBy', 'type'],
      ['sortBy', 'foldersOnTop']]);
  assert.equal(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.project.options'), false, 'header must not open the palette Quick Pick');
  key('Escape');
  assert.ok(popup(), 'first Escape returns to the parent menu row');
  assert.equal(workbench.activeElement, row('Sort By').children[0]);
  key('Escape');
  assert.equal(popup(), undefined);
  assert.equal(workbench.activeElement, options);
});

test('Project Appearance File Nesting opens its dialog and separates Cancel from OK', async () => {
  let settings = {enabled: false, rules: [{parentSuffix: '.ts', childSuffixes: ['.js', '.js.map']}]};
  const saves = [];
  const workbench = createWorkbench('intellij', false, 1, [], {externalCommands: {
    'rocketbrain.project.optionState': () => ({viewMode: 'project', groups: {
      behavior: [], appearance: [{id: 'fileDetails', label: 'File Details', kind: 'checkbox', checked: false, enabled: true}],
      sortBy: [],
    }}),
    'rocketbrain.project.fileNestingState': () => settings,
    'rocketbrain.project.saveFileNesting': request => {
      saves.push(JSON.parse(JSON.stringify(request)));
      settings = request.settings;
      return settings;
    },
  }});
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'File Nesting');
  const button = (scope, label) => descendants(scope).find(item => item.tag === 'button' && item.textContent === label);
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const open = async () => {
    options.click(); await flush();
    const popup = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
    const appearance = popup.children.find(item => item.children[0]?.textContent === 'Appearance');
    appearance.children[0].click();
    button(appearance.children[1], 'File Nesting…').click(); await flush(); await flush();
    return dialog();
  };
  let current = await open();
  assert.ok(current);
  assert.equal(descendants(current).find(item => item.attributes.get('aria-label') ===
    'Show files with the same names as nested').checked, false);
  button(current, 'Cancel').click();
  assert.equal(dialog(), undefined);
  assert.deepEqual(saves, []);
  current = await open();
  const enabled = descendants(current).find(item => item.attributes.get('aria-label') ===
    'Show files with the same names as nested');
  enabled.checked = true; enabled.listeners.get('change')();
  button(current, 'Add').click();
  const parent = descendants(current).find(item => item.attributes.get('aria-label') === 'Parent file suffix 2');
  const children = descendants(current).find(item => item.attributes.get('aria-label') === 'Child file suffixes 2');
  parent.value = '.scss'; parent.listeners.get('input')();
  children.value = '.css, .css.map'; children.listeners.get('input')();
  button(current, 'OK').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(saves[0], {expected: {enabled: false, rules: [{parentSuffix: '.ts',
    childSuffixes: ['.js', '.js.map']}]}, settings: {enabled: true, rules: [
    {parentSuffix: '.ts', childSuffixes: ['.js', '.js.map']},
    {parentSuffix: '.scss', childSuffixes: ['.css', '.css.map']},
  ]}});
  current = await open();
  assert.equal(descendants(current).find(item => item.attributes.get('aria-label') ===
    'Show files with the same names as nested').checked, true);
  button(current, 'Cancel').click();
});

test('Project Sort By submenu flips above a bottom row and scrolls in a short viewport', async () => {
  let resolveState;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.optionState': () => new Promise(resolve => { resolveState = resolve; }),
  } });
  await flush();
  const viewport = workbench.root.ownerDocument.defaultView;
  viewport.innerHeight = 240;
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const popup = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const sortBy = popup.children.find(row => row.children[0]?.textContent === 'Sort By');
  let rowTop = 176;
  sortBy.children[0].getBoundingClientRect = () => ({ top: rowTop, bottom: rowTop + 27 });
  const submenu = sortBy.children[1];
  Object.defineProperty(submenu, 'scrollHeight', { get() { return this.children.length * 27 + 8; } });
  const key = name => workbench.documentListeners.get('keydown')({ key: name,
    preventDefault() {}, stopPropagation() {} });
  sortBy.children[0].focus();
  key('ArrowRight');
  assert.equal(submenu.style.top, '-4px', 'the loading row fits below its parent');
  resolveState({ viewMode: 'project', groups: {
    behavior: [], appearance: [], sortBy: [
      { id: 'name', label: 'Name', kind: 'radio', checked: true, enabled: true },
      { id: 'type', label: 'Type', kind: 'radio', checked: false, enabled: true },
      { id: 'modifiedNewest', label: 'Modification Time (Newest First)', kind: 'radio', checked: false, enabled: true },
      { id: 'modifiedOldest', label: 'Modification Time (Oldest First)', kind: 'radio', checked: false, enabled: true },
      { id: 'foldersOnTop', label: 'Folders Always on Top', kind: 'checkbox', checked: true, enabled: true },
    ],
  } });
  await flush();
  // Five rows and the recorded separator before Folders Always on Top.
  assert.deepEqual(submenu.children.map(child => child.attributes.get('role')),
    ['menuitemradio', 'menuitemradio', 'menuitemradio', 'menuitemradio', 'separator', 'menuitemcheckbox']);
  assert.equal(submenu.style.maxHeight, '168px');
  assert.equal(submenu.style.top, '-137px', 'six rows flip upward to remain inside the viewport');
  viewport.innerHeight = 150;
  rowTop = 70;
  workbench.windowListeners.get('resize')();
  assert.equal(submenu.style.maxHeight, '105px', 'a short viewport caps submenu height');
  assert.equal(submenu.style.top, '-62px', 'the scrollable menu stays eight pixels from the top');
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-tool-window-context-submenu\.rb-project-option-submenu\s*\{[^}]*overflow-y:\s*auto/s);
  key('Escape');
  key('Escape');
  assert.equal(workbench.windowListeners.has('resize'), false, 'closing the menu removes its resize listener');
});

test('Project Options does not show editable values when the Project extension is unavailable', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  options.click(); await flush();
  const behavior = popup().children.find(row => row.children[0]?.textContent === 'Behavior');
  behavior.children[0].click();
  assert.equal(behavior.children[1].children[0].textContent, 'Project options unavailable');
  assert.equal(behavior.children[1].children[0].disabled, true);
  assert.ok(popup(), 'the user can still leave the Project menu');
});

// Edit Scopes… opens Settings at Appearance & Behavior › Scopes, as in the original (orig-idea/project-edit-scopes-0284.png); the
// named scopes saved there are views in the Project view list after the built-in ones.
test('Project Edit Scopes opens Settings Scopes and named scopes become Project views', async () => {
  const selected = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.getView': () => selected.at(-1) || 'projectFiles',
    'rocketbrain.project.scopeState': () => ({ scopes: [], viewMode: 'projectFiles' }),
    'rocketbrain.project.selectView': id => { selected.push(id); return id; },
    'rocketbrain.db.fileScopesState': () => ({ revision: 0, scopes: [] }),
  } });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const settings = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  options.click();
  popup().children.find(row => row.children[0]?.textContent === 'Edit Scopes…').children[0].click();
  await flush(); await flush();
  assert.equal(popup(), undefined);
  assert.ok(descendants(settings()).some(element => element.textContent === 'Appearance & Behavior › Scopes'));
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-scopes-backdrop')), false, 'no separate editor');
  descendants(settings()).find(element => element.tag === 'button' && element.textContent === 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.projectScopesChanged', [{ id: 'scope:tests', label: 'Tests Only' }]);
  const switcher = workbench.toolHeader('sidebar').children.find(child => child.className === 'rb-project-view-switcher');
  switcher.children[0].click();
  const viewList = workbench.root.children.find(child => child.className === 'rb-project-view-list');
  assert.equal(viewList.children.at(-1).textContent, 'Tests Only');
  viewList.children.at(-1).click(); await flush();
  assert.deepEqual(selected, ['scope:tests']);
  assert.equal(switcher.children[0].textContent, 'Tests Only');
  await workbench.commands.executeCommand('rocketbrain.desktop.projectScopesChanged', [{ id: 'scope:tests', label: 'Renamed Tests' }]);
  assert.equal(switcher.children[0].textContent, 'Renamed Tests');
  options.click();
  popup().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0].click();
  assert.equal(switcher.children[1].children.at(-1).textContent, 'Renamed Tests');
});

test('Project Speed Search focuses its tree before opening the native list finder', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const popup = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const start = workbench.events.length;
  popup.children.find(row => row.children[0]?.textContent === 'Speed Search').children[0].click();
  await flush();
  const actions = workbench.events.slice(start);
  const focus = actions.findIndex(event => event[0] === 'open-view' && event[1] === 'rocketbrain.project');
  const finder = actions.findIndex(event => event[0] === 'command' && event[1] === 'list.find');
  assert.ok(focus >= 0 && finder > focus, 'Speed Search opens Project before its native list finder');
  assert.equal(workbench.root.children.some(child => child.className === 'rb-tool-window-context-menu'), false);
});

test('Project Resize changes its docked edge and Help opens the documented reference', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  options.click();
  const resize = popup().children.find(row => row.children[0]?.textContent === 'Resize');
  assert.deepEqual(resize.children[1].children.map(item => item.textContent),
    ['Stretch to Left', 'Stretch to Right', 'Stretch to Top', 'Stretch to Bottom', 'Maximize Tool Window']);
  assert.deepEqual(resize.children[1].children.map(item => !!item.disabled), [false, false, true, true, false],
    'a side tool window cannot stretch up or down');
  resize.children[0].click();
  assert.equal(resize.children[1].hidden, false);
  resize.children[1].children[1].click();
  assert.deepEqual(workbench.events.filter(event => event[0] === 'resize').at(-1),
    ['resize', 'workbench.parts.sidebar', 40, 0]);
  options.click();
  popup().children.find(row => row.children[0]?.textContent === 'Help').children[0].click();
  await flush();
  const opened = workbench.events.filter(event => event[0] === 'command' && event[1] === 'vscode.open').at(-1);
  assert.equal(opened[2].toString(), 'https://www.jetbrains.com/help/idea/project-tool-window.html');
});

test('Project removal survives restart and View Tool Windows or Alt+1 restores the rail button', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  const remove = async () => {
    workbench.toolHeader('sidebar').children.find(child => child.className.includes('rb-tool-header-options')).click();
    workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
      .children.find(child => child.children[0]?.textContent === 'Remove from Sidebar').children[0].click();
    await flush();
  };
  await remove();
  assert.equal(workbench.button('Project').hidden, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.projectRemovedFromSidebar.v1'), 'true');
  // IntelliJ IDEA lists a removed tool window in the More list of the tool window bar.
  workbench.button('More Tools').click();
  await flush();
  const more = workbench.root.children.find(child => child.className.includes('rb-more-tool-windows-menu'));
  const project = more.children.find(row => row.attributes.get('aria-label') === 'Project');
  assert.deepEqual(project.children.map(part => part.textContent ?? ''), ['', 'Project', 'Alt+1']);
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  const switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  assert.equal(switcher.children[1].children[0].children.some(row => row.attributes.get('aria-label') === 'Project'), false);
  workbench.windowListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(workbench.root.children.includes(switcher), false);
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  assert.equal(workbench.button('Project').hidden, true);
  assert.equal(workbench.visible.has(0), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindow.0');
  assert.equal(workbench.button('Project').hidden, false);
  await remove();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.equal(workbench.button('Project').hidden, false);
  assert.equal(profileStorage.get('rocketbrain.workbench.projectRemovedFromSidebar.v1'), 'false');
});

test('Database Explorer keeps one live tree through five view modes and restores its own bounds', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const choices = () => popup().children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  const choose = async index => { options.click(); choices()[index].click(); await flush(); };
  options.click();
  assert.deepEqual(choices().map(item => item.textContent),
    ['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window']);
  assert.deepEqual(choices().map(item => item.attributes.get('aria-checked')),
    ['true', 'false', 'false', 'false', 'false']);
  choices()[1].click();
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-unpinned');
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.has(0), false);
  workbench.button('Database Explorer').click();
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  await choose(2);
  const overlay = workbench.root.children.find(child => child.className.includes('rb-database-detached'));
  assert.ok(overlay);
  assert.equal(workbench.databaseTree.node.parentElement, overlay.children[1]);
  assert.equal(workbench.databaseTree.visible, true);
  assert.equal(workbench.visible.has(0), false);
  workbench.focus('workbench.parts.editor');
  await flush();
  assert.equal(workbench.databaseTree.node.parentElement, workbench.nativeDatabaseTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedOpen.v1'), 'false');
  workbench.button('Database Explorer').click();
  await flush();
  assert.ok(workbench.root.children.some(child => child.className.includes('rb-database-detached')));
  workbench.root.children.find(child => child.className.includes('rb-database-detached'))
    .children[0].children[2].click();
  choices()[3].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(workbench.auxiliaryWindows[0].options.alwaysOnTop, true);
  assert.equal(workbench.databaseTree.node.parentElement,
    workbench.auxiliaryWindows[0].container.children[0].children[1]);
  workbench.auxiliaryWindows[0].container.children[0].children[0].children[2].click();
  choices()[4].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.equal(workbench.auxiliaryWindows[1].options.nativeTitlebar, true);
  assert.deepEqual(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedBounds.v1')),
    { x: 100, y: 100, width: 440, height: 800 });
  const restarted = createWorkbench('datagrip', false, 1, [], {
    profileStorage: new Map(workbench.profileStorage),
  });
  await flush();
  assert.equal(restarted.auxiliaryWindows.length, 1);
  assert.equal(restarted.databaseTree.node.parentElement.className, 'rb-project-detached-body');
  assert.equal(restarted.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'window');
  workbench.auxiliaryWindows[1].container.children[0].children[0].children[2].click();
  choices()[0].click();
  await flush();
  // Code OSS asks before it closes a window while a key such as Shift is down, but not when Rocketbrain closes its own.
  assert.deepEqual(workbench.events.filter(([name]) => name === 'aux-close' || name === 'aux-asks').map(([name]) => name), ['aux-close', 'aux-close']);
  assert.equal(workbench.databaseTree.node.parentElement, workbench.nativeDatabaseTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedOpen.v1'), 'false');
});

test('an undocked tool window keeps the size of its place while that is away', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const choose = async index => {
    workbench.toolHeader('sidebar').children.find(child => child.className.includes('rb-tool-header-options')).click();
    workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
      .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[index].click();
    await flush();
  };
  const overlay = () => workbench.root.children.find(child => child.className.includes('rb-database-detached'));
  workbench.partSizes.set('workbench.parts.sidebar', { width: 372, height: 800 });
  await choose(2);
  assert.equal(overlay().style.width, '372px');
  // The layout knows no size for a part that is hidden.
  workbench.partSizes.set('workbench.parts.sidebar', { width: 0, height: 0 });
  workbench.focus('workbench.parts.editor');
  await flush();
  assert.equal(overlay(), undefined);
  workbench.button('Database Explorer').click();
  await flush();
  assert.equal(overlay().style.width, '372px');
});

test('Database Explorer detached host failure restores its prior live tree and selected mode', async () => {
  const failures = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    failAuxiliaryOpen: options => options.alwaysOnTop === false,
    onNotificationError: error => failures.push(error),
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const choices = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  options.click(); choices()[3].click(); await flush();
  workbench.auxiliaryWindows[0].container.children[0].children[0].children[2].click();
  choices()[4].click(); await flush();
  assert.equal(failures.length, 1);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.databaseTree.node.parentElement,
    workbench.auxiliaryWindows[1].container.children[0].children[1]);
  assert.equal(workbench.nativeDatabaseTreeContainer.children.length, 0);
});

test('Database Explorer in an auxiliary window retains its table double-click action', async () => {
  const opened = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.openSelectedTable': () => opened.push('table') },
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(child => child.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', true);
  const table = { getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: selector => selector.includes('.codicon-table') ? {} : null };
  const target = { closest: selector => selector === '.monaco-list-row' ? table : null };
  workbench.auxiliaryWindows[0].container.listeners.get('dblclick')({ button: 0, target });
  await flush();
  assert.deepEqual(opened, ['table']);
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.equal(workbench.auxiliaryWindows[0].container.listeners.has('dblclick'), false);
});

test('Run View Mode preserves its webview in Dock modes and offers all five modes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  workbench.button('Run').click();
  await flush();
  const options = workbench.toolHeader('panel').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const choices = () => popup().children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  options.click();
  assert.deepEqual(choices().map(item => item.disabled),
    [undefined, undefined, undefined, undefined, undefined]);
  choices()[1].click();
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-unpinned');
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.java.runTool'));
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.has(1), false);
  workbench.button('Run').click();
  await flush();
  options.click(); choices()[0].click(); await flush();
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.get(1), 'workbench.view.extension.rocketbrain-java-run');
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
});

test('Run Float moves the window out of its dock with its own Options and Hide buttons', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.runWidget.state': () => runState() } });
  await flush();
  workbench.button('Run').click();
  await flush();
  workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options')).click();
  const modes = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  modes()[3].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  const shell = workbench.auxiliaryWindows[0].container.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const named = name => descendants(shell).find(element => element.getAttribute?.('aria-label') === name);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'true');
  assert.equal(workbench.visible.has(1), false, 'the dock is hidden while the window stands on its own');
  workbench.button("Run 'Main.java'").click(); await flush();
  assert.equal(workbench.visible.has(1), false, 'a new run keeps the window where it is');
  assert.ok(named('Options for Run'));
  named('Hide Run tool window').click();
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  workbench.button('Run').click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  workbench.auxiliaryWindows[1].closeByUser();
  await flush();
  assert.equal(workbench.auxiliaryWindows[1].container.children.some(child =>
    child.className.includes('rb-run-detached')), false);
});

test('Run Undock covers the editor while active and restores from its rail button', async () => {
  const workbench = createWorkbench('intellij', false, 1, []);
  await flush();
  workbench.button('Run').click(); await flush();
  const options = workbench.toolHeader('panel').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  let shell = workbench.root.children.find(child => child.className.includes('rb-run-detached'));
  assert.ok(shell);
  assert.equal(shell.classList.contains('rb-project-detached-bottom'), true);
  assert.equal(workbench.visible.has(1), false);
  shell.listeners.get('keydown')({ key: 'Escape', shiftKey: true, preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(workbench.root.children.includes(shell), false, 'Shift+Escape hides the window');
  workbench.button('Run').click(); await flush();
  shell = workbench.root.children.find(child => child.className.includes('rb-run-detached'));
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  await flush();
  assert.equal(workbench.root.children.includes(shell), false);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  workbench.button('Run').click(); await flush();
  shell = workbench.root.children.find(child => child.className.includes('rb-run-detached'));
  assert.ok(shell);
  const editor = workbench.root.ownerDocument.createElement('div'); editor.className = 'monaco-editor';
  workbench.part('workbench.parts.editor').append(editor);
  workbench.root.listeners.get('pointerdown')({ target: editor });
  await flush();
  assert.equal(workbench.root.children.includes(shell), false);
});

test('Run Window comes back after a mode switch and remembers closed bounds', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage, pick: 'Window' });
  await flush();
  workbench.button('Run').click(); await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'window');
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'true');
  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.auxiliaryWindows[0].container.children.some(child =>
    child.className.includes('rb-run-detached')), false);
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'true');
  workbench.button('Java Mode').click(); await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.ok(workbench.auxiliaryWindows[1].container.children.some(child => child.className.includes('rb-run-detached')));
  workbench.auxiliaryWindows[1].closeByUser(); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.ok(JSON.parse(profileStorage.get('rocketbrain.workbench.runDetachedBounds.v1')).width >= 200);
  const restarted = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  assert.equal(restarted.auxiliaryWindows.length, 0, 'a user-closed Run window does not reopen by itself');
  await restarted.commands.executeCommand('rocketbrain.desktop.focusRunToolWindow'); await flush();
  assert.equal(restarted.auxiliaryWindows.length, 1, 'Alt+4 opens it as a window again');
  assert.equal(restarted.auxiliaryWindows[0].options.nativeTitlebar, true);
  restarted.auxiliaryWindows[0].closeByUser(); await flush();
});

test('a run in the Database mode opens the Run window at the bottom and puts Run on the lower bar, as DataGrip does', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const lower = workbench.rail.children.find(item => item.className.includes('rb-database-bottom-tools'));
  const labels = items => items.map(item => item.attributes.get('aria-label'));
  assert.deepEqual(labels(lower.children), ['TODO', 'Run', 'Notifications']);
  const run = lower.children.find(item => item.attributes.get('aria-label') === 'Run');
  assert.equal(run.hidden, true, 'nothing has run yet');
  assert.equal(workbench.contextValue('rocketbrain.databaseRunWindow'), false);
  await workbench.instance.showRun('run');
  await flush();
  assert.equal(workbench.contextValue('rocketbrain.databaseRunWindow'), true);
  assert.deepEqual(workbench.events.filter(([kind]) => kind === 'open-container').at(-1), ['open-container', 'workbench.view.extension.rocketbrain-java-run']);
  assert.equal(run.hidden, false);
  workbench.dispose();
});

test('the header of the detached Run window opens the Run tool window menu', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { pick: 'Window' });
  await flush();
  workbench.button('Run').click(); await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const header = descendants(workbench.auxiliaryWindows[0].container).find(element => element.className === 'rb-project-detached-header');
  let prevented = false;
  header.listeners.get('contextmenu')({ target: header, clientX: 40, clientY: 12,
    preventDefault() { prevented = true; }, stopPropagation() {} });
  const menu = [workbench.root, workbench.auxiliaryWindows[0].container].flatMap(descendants)
    .find(element => element.className === 'rb-tool-window-context-menu');
  assert.equal(prevented, true);
  assert.equal(menu?.attributes.get('aria-label'), 'Run tool window');
  // The menu of the header, as the docked window has it, not the menu of the bar button.
  const rows = descendants(menu).filter(element => element.attributes?.get('role') === 'menuitem').map(element => element.textContent);
  assert.equal(rows[0], 'Close All');
  assert.ok(!rows.includes('Show Tool Window Names'), rows.join());
  workbench.auxiliaryWindows[0].closeByUser(); await flush();
});

test('Run detached mode rolls back to a working dock when its window cannot open', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { pick: 'Window',
    failAuxiliaryOpen: options => options.nativeTitlebar });
  await flush();
  workbench.button('Run').click(); await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await assert.rejects(workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode'),
    /Auxiliary window unavailable/);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.equal(workbench.auxiliaryWindows.length, 0);
  assert.equal(workbench.visible.get(1), 'workbench.view.extension.rocketbrain-java-run');
});

test('Run startup restores a working dock when its saved window cannot open', async () => {
  const profileStorage = new Map([
    ['rocketbrain.workbench.runToolWindowViewMode.v1', 'window'],
    ['rocketbrain.workbench.runDetachedOpen.v1', 'true'],
  ]);
  const failures = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    profileStorage, onNotificationError: error => failures.push(error), failAuxiliaryOpen: options => options.nativeTitlebar,
  });
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.equal(workbench.auxiliaryWindows.length, 0);
  assert.equal(workbench.visible.get(1), 'workbench.view.extension.rocketbrain-java-run');
  assert.equal(failures.length, 1);
});

test('Window Active Tool Window View Mode reaches the Database Explorer host', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { pick: 'Float' });
  await flush();
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainActiveToolWindowMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.activeToolViewMode'));
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.ok(workbench.events.some(event => event[0] === 'pick' &&
    event[1] === 'Database Explorer View Mode' && event[2].length === 5));
});

test('Window View Mode targets a focused Run view with all five modes', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { pick: 'Dock Unpinned' });
  await flush();
  workbench.button('Run').click();
  await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  assert.ok(workbench.events.some(event => event[0] === 'pick' &&
    event[1].startsWith('Run View Mode') &&
    JSON.stringify(event[2]) === JSON.stringify(['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window'])));
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-unpinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), undefined);
});

test('Database Explorer detached mode is independent of Java while switching workspace modes', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(child => child.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(workbench.databaseTree.node.parentElement, workbench.nativeDatabaseTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedOpen.v1'), 'true');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), undefined);
  const javaExplorer = workbench.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer');
  javaExplorer.click(); await flush();
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.auxiliaryWindows.length, 1, 'the Java button uses its right dock');
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.equal(workbench.databaseTree.node.parentElement,
    workbench.auxiliaryWindows[1].container.children[0].children[1]);
});

test('Project Space preview floats beside the selected row and opens a file only on request', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { rejectRawHtml: true,
    externalCommands: {
      'rocketbrain.project.previewOpen': () => calls.push('open'),
      'rocketbrain.project.previewDismissed': request => calls.push(['dismissed', request]),
    } });
  await flush();
  workbench.projectTree.node.className = 'monaco-list-row focused';
  workbench.projectTree.node.getBoundingClientRect = () => ({ left: 100, right: 300, top: 200, bottom: 220 });
  const request = { key: 'file:///Service.java', token: 1, title: 'Service.java',
    text: 'class Service {\n  String html = "<script>";\n}' };
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request), true);
  let popup = workbench.root.querySelector('.rb-project-space-preview');
  assert.ok(popup);
  assert.equal(popup.attributes.get('role'), 'dialog');
  assert.equal(popup.style.left, '312px');
  assert.equal(popup.style.top, '184px');
  assert.equal(popup.children[1].children.length, 3);
  assert.equal(popup.children[1].children[1].children[1].textContent, '  String html = "<script>";');
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);

  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview',
    { ...request, token: 2 }), true);
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), popup);
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ['dismissed', { key: request.key, token: 2 }]);

  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request), true);
  popup = workbench.root.querySelector('.rb-project-space-preview');
  popup.children[0].children[1].click();
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['dismissed', { key: request.key, token: 2 }], 'open']);
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);
});

test('Project Space preview closes on outside click and when Java mode ends', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.previewDismissed': request => calls.push(request),
  } });
  await flush();
  const request = { key: 'file:///Service.java', token: 7, title: 'Service.java', text: 'class Service {}' };
  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  workbench.documentListeners.get('pointerdown')({ target: workbench.part('workbench.parts.editor') });
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ key: request.key, token: 7 }]);

  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  await workbench.commands.executeCommand('rocketbrain.desktop.closeProjectSpacePreview');
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.equal(calls.length, 1, 'extension-initiated close must not notify itself');

  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  workbench.root.querySelector('.rb-project-space-preview').children[0].children[2].click();
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.equal(calls.length, 2, 'Close button must release the extension preview state');

  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), { key: request.key, token: 7 });
});

test('Java Show Usages uses a movable Workbench popup with scoped rows and exact action input', async () => {
  const inputs = [];
  const workbench = createWorkbench('intellij', false, 1, [], { rejectRawHtml: true,
    externalCommands: { 'rocketbrain.java.usagePopupInput': payload => inputs.push(payload) } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 31}), true);
  const popup = workbench.root.querySelector('.rb-java-usages-popup');
  assert.ok(popup);
  assert.equal(popup.attributes.get('role'), 'dialog');
  const update = {
    id: 31, revision: 1, busy: false, title: 'Usages of run · Found 2 usages',
    placeholder: 'Project Files', buttons: [
      {id: 'scope', label: 'Change search scope', hidden: false},
      {id: 'filter:java', label: 'Hide Java usages', hidden: false},
      {id: 'find', label: 'Show all results in Find', hidden: false}
    ], items: [
      {kind: 'usage', label: 'One.java', description: '4:3 · src/One.java', detail: '<script>call()</script>'},
      {kind: 'more', label: 'Show 100 more usages…', description: '2 of 102 visible', detail: ''}
    ]
  };
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup', update), true);
  assert.equal(popup.children[0].children[0].textContent, 'Usages of run · Found 2 usages');
  assert.equal(popup.children[2].children[0].children[2].textContent, '<script>call()</script>');
  assert.equal(popup.children[1].children[1].attributes.get('aria-pressed'), 'true');
  popup.children[1].children[1].click();
  popup.children[2].children[0].click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(inputs.slice(0, 2))), [
    {id: 31, revision: 1, action: 'button', buttonId: 'filter:java'},
    {id: 31, revision: 1, action: 'accept', index: 0}
  ]);
  const before = popup.style.left;
  popup.children[0].listeners.get('pointerdown')({button: 0, target: popup.children[0],
    clientX: 100, clientY: 100, preventDefault() {}});
  workbench.documentListeners.get('pointermove')({clientX: 180, clientY: 130});
  workbench.documentListeners.get('pointerup')();
  assert.notEqual(popup.style.left, before);
  workbench.documentListeners.get('keydown')({key: 'ArrowDown', target: popup,
    preventDefault() {}, stopPropagation() {}});
  assert.equal(popup.children[2].children[1].attributes.get('aria-selected'), 'true');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup',
    {...update, revision: 2, items: update.items.map((item, index) =>
      index === 0 ? {...item, detail: 'refreshed snippet'} : item)}), true);
  assert.equal(popup.children[2].children[1].attributes.get('aria-selected'), 'true',
    'a snippet refresh must not move keyboard selection to another usage');
  workbench.documentListeners.get('keydown')({key: 'Enter', target: popup.children[2].children[1],
    preventDefault() {}, stopPropagation() {}});
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(inputs.at(-1))), {id: 31, revision: 2, action: 'accept', index: 1});
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideJavaUsagesPopup', {id: 31}), true);
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup'), undefined);
  assert.equal(inputs.filter(input => input.action === 'hide').length, 0,
    'extension-originated hide must not echo a close event');
});

test('Java Show Usages leaves Enter on Scope, Find and Close to their focused buttons', async () => {
  const inputs = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.usagePopupInput': payload => inputs.push(payload)
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 41});
  await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup', {
    id: 41, revision: 1, busy: false, title: 'Usages of run · Found 1 usage', placeholder: '',
    buttons: [
      {id: 'scope', label: 'Change search scope', hidden: false},
      {id: 'filter:java', label: 'Hide Java usages', hidden: false},
      {id: 'find', label: 'Show all results in Find', hidden: false}
    ],
    items: [{kind: 'usage', label: 'Caller.java', description: '4:3', detail: 'run()'}]
  });
  const popup = workbench.root.querySelector('.rb-java-usages-popup');
  const enter = target => {
    let prevented = false;
    target.focus();
    workbench.documentListeners.get('keydown')({key: 'Enter', target,
      preventDefault() {prevented = true;}, stopPropagation() {}});
    return prevented;
  };
  const scope = popup.children[1].children[0];
  const filter = popup.children[1].children[1];
  const find = popup.children[1].children[2];
  const close = popup.children[0].children[1];
  for (const button of [scope, filter, find]) {
    const before = inputs.length;
    assert.equal(enter(button), false, 'the capture handler must leave native button Enter alone');
    assert.equal(inputs.length, before, 'Enter on a toolbar button must not jump to the selected usage');
    button.click();
  }
  assert.equal(enter(close), false);
  assert.deepEqual(JSON.parse(JSON.stringify(inputs)), [
    {id: 41, revision: 1, action: 'button', buttonId: 'scope'},
    {id: 41, revision: 1, action: 'button', buttonId: 'filter:java'},
    {id: 41, revision: 1, action: 'button', buttonId: 'find'}
  ]);
  close.click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(inputs.at(-1))), {id: 41, revision: 1, action: 'hide'});
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup'), undefined);
});

test('Java Show Usages releases captured drag on cancel and ignores later pointer moves', async () => {
  const workbench = createWorkbench('intellij');
  await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 42});
  const popup = workbench.root.querySelector('.rb-java-usages-popup');
  const header = popup.children[0];
  const captured = new Set();
  header.setPointerCapture = id => captured.add(id);
  header.hasPointerCapture = id => captured.has(id);
  header.releasePointerCapture = id => captured.delete(id);
  const start = id => header.listeners.get('pointerdown')({
    button: 0, target: header, pointerId: id, clientX: 100, clientY: 100, preventDefault() {}
  });
  start(7);
  assert.equal(captured.has(7), true);
  const original = popup.style.left;
  workbench.documentListeners.get('pointermove')({pointerId: 8, clientX: 180, clientY: 130});
  assert.equal(popup.style.left, original, 'another pointer cannot move the captured popup');
  workbench.documentListeners.get('pointermove')({pointerId: 7, clientX: 180, clientY: 130});
  assert.notEqual(popup.style.left, original);
  workbench.documentListeners.get('pointercancel')({pointerId: 7});
  assert.equal(captured.has(7), false);
  const stopped = popup.style.left;
  workbench.documentListeners.get('pointermove')({pointerId: 7, clientX: 240, clientY: 130});
  assert.equal(popup.style.left, stopped, 'cancelled drag cannot resume');
  start(9);
  captured.delete(9);
  header.listeners.get('lostpointercapture')({pointerId: 9});
  workbench.documentListeners.get('pointermove')({pointerId: 9, clientX: 250, clientY: 130});
  assert.equal(popup.style.left, stopped, 'lost capture ends the drag');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideJavaUsagesPopup', {id: 42});
});

test('Java Show Usages rejects stale or malformed data and closes when the mode changes', async () => {
  const inputs = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.usagePopupInput': payload => inputs.push(payload)
  } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 6}), true);
  const update = {id: 6, revision: 2, busy: true, title: 'Searching', placeholder: '',
    buttons: [{id: 'scope', label: 'Change search scope', hidden: false}], items: []};
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup', update), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup',
    {...update, revision: 1, title: 'Old results'}), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup',
    {...update, revision: 3, items: [{kind: 'usage', label: 'Bad', description: '', detail: 7}]}), false);
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup').children[0].children[0].textContent, 'Searching');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush();
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(inputs)), [{id: 6, revision: 2, action: 'hide'}]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 7}), false);
});

test('Project Undock moves one tree into an editor overlay and returns it on focus loss', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  const overlay = workbench.root.children.find(child => child.className.includes('rb-project-undock'));
  assert.ok(overlay);
  assert.equal(workbench.visible.has(0), false);
  assert.equal(workbench.projectTree.node.parentElement, overlay.children[1]);
  assert.equal(workbench.projectTree.visible, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'undock');
  workbench.focus('workbench.parts.titlebar');
  await flush();
  assert.ok(workbench.root.children.some(child => child.className.includes('rb-project-undock')),
    'Project remains open after focus returns from its View Mode menu to the workbench chrome');
  workbench.focus('workbench.parts.editor');
  await flush();
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-project-undock')), false);
  assert.equal(workbench.projectTree.node.parentElement, workbench.nativeProjectTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.ok(workbench.root.children.some(child => child.className.includes('rb-project-undock')));
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'true');
  workbench.root.listeners.get('pointerdown')({ target: workbench.part('workbench.parts.editor') });
  await flush();
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-project-undock')), false,
    'clicking the editor also closes Undock when focus is already in the editor');
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-project-undock')), false);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
});

test('Float and Window use a real auxiliary host, preserve bounds, and return the tree on close', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const choose = index => {
    options.click();
    const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
    menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[index].click();
  };
  choose(3);
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(workbench.auxiliaryWindows[0].options.alwaysOnTop, true);
  assert.equal(workbench.auxiliaryWindows[0].options.frameless, true);
  assert.equal(workbench.auxiliaryWindows[0].options.nativeTitlebar, false);
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.auxiliaryWindows[0].options.bounds)),
    { width: 440, height: 800 });
  assert.equal(workbench.auxiliaryWindows[0].container.children[1].className, 'rb-workbench-style');
  assert.ok(workbench.auxiliaryWindows[0].container.children[1].textContent.includes('.rb-project-detached-header'));
  assert.equal(workbench.projectTree.node.parentElement.className, 'rb-project-detached-body');
  assert.equal(workbench.visible.has(0), false);
  const detachedHide = workbench.auxiliaryWindows[0].container.children[0].children[0].children[1];
  assert.equal(detachedHide.attributes.get('aria-label'), 'Hide Project tool window');
  detachedHide.click();
  await flush();
  assert.equal(workbench.projectTree.node.parentElement, workbench.nativeProjectTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.deepEqual(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedBounds.v1')),
    { x: 100, y: 100, width: 440, height: 800 });
  // View Mode is in the floating window's header Options menu, as in IntelliJ IDEA.
  const floating = workbench.auxiliaryWindows[1].container;
  const nodes = node => [node, ...(node.children ?? []).flatMap(nodes)];
  nodes(floating).find(node => node.attributes?.get('aria-label') === 'Options for Project').click();
  const menu = [floating, workbench.root].flatMap(nodes).find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 3);
  assert.equal(workbench.auxiliaryWindows[2].options.alwaysOnTop, false);
  assert.equal(workbench.auxiliaryWindows[2].options.frameless, false);
  assert.equal(workbench.auxiliaryWindows[2].options.nativeTitlebar, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'window');
  let prevented = false, stopped = false;
  workbench.auxiliaryWindows[2].window.sendKey({
    key: 'F4', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false,
    preventDefault() { prevented = true; }, stopImmediatePropagation() { stopped = true; },
  });
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false',
    'closing a native Project window clears its pressed state before a rail click can race it');
  await flush();
  assert.equal(prevented && stopped, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.equal(workbench.auxiliaryWindows.length, 4);
  const restarted = createWorkbench('intellij', false, 1, [], {
    profileStorage: new Map(workbench.profileStorage),
  });
  await flush(); await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(restarted.auxiliaryWindows.length, 1);
  assert.equal(restarted.auxiliaryWindows[0].options.alwaysOnTop, false);
  assert.equal(restarted.auxiliaryWindows[0].options.nativeTitlebar, true);
  assert.equal(restarted.projectTree.node.parentElement.className, 'rb-project-detached-body');
});

test('a failed detached mode switch restores the previous Project host and its single tree', async () => {
  const failures = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    failAuxiliaryOpen: options => options.alwaysOnTop === false,
    onNotificationError: error => failures.push(error),
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  let menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  const firstHost = workbench.auxiliaryWindows[0].container;
  const detachedOptions = firstHost.children[0].children[0].children[2];
  detachedOptions.click();
  menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  assert.equal(failures.length, 1);
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'true');
  assert.equal(workbench.projectTree.node.parentElement,
    workbench.auxiliaryWindows[1].container.children[0].children[1]);
  assert.equal(workbench.nativeProjectTreeContainer.children.length, 0);
});

test('a second auxiliary window failure falls back to a consistent Dock Pinned Project', async () => {
  let attempts = 0;
  const failures = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    failAuxiliaryOpen: () => ++attempts >= 2,
    onNotificationError: error => failures.push(error),
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  let menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  const detachedOptions = workbench.auxiliaryWindows[0].container.children[0].children[0].children[2];
  detachedOptions.click();
  menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  assert.equal(attempts, 3);
  assert.equal(failures.length, 1);
  assert.equal(workbench.projectTree.node.parentElement, workbench.nativeProjectTreeContainer);
  assert.equal(workbench.projectTree.visible, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  assert.equal(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.layoutState.java')).projectViewMode,
    'dock-pinned');
});

test('detaching a collapsed Project opens its tree and restores a replaced native host', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    projectTreeInitiallyUnrendered: true,
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  assert.equal(workbench.viewExpanded.get('rocketbrain.project'), true);
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.project'));
  const replacement = workbench.nativeProjectTreeContainer.ownerDocument.createElement('div');
  workbench.projectTree.show(replacement);
  assert.equal(workbench.projectTree.node.parentElement.className, 'rb-project-detached-body');
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.equal(workbench.projectTree.node.parentElement, replacement);
  assert.equal(workbench.projectTree.visible, false);
  await Promise.all([
    workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow'),
    workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow'),
  ]);
  assert.equal(workbench.auxiliaryWindows.length, 2, 'concurrent focus requests share one auxiliary window');
});

test('Undock follows the Project tool window when Move to changes its edge', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  let menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  const overlay = workbench.root.children.find(child => child.className.includes('rb-project-undock'));
  overlay.children[0].children[2].click();
  menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const moveRow = menu.children.find(row => row.children[0]?.textContent === 'Move to');
  moveRow.children[0].click();
  moveRow.children[1].children.find(item => item.textContent === 'Right Top').click();
  await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain'), 2);
  assert.equal(overlay.classList.contains('rb-project-detached-right'), true);
  assert.equal(workbench.projectTree.node.parentElement, overlay.children[1]);
});

test('Database Explorer survives late native Explorer restoration on startup and after trust', async () => {
  const database = 'workbench.view.extension.rocketbrain-database';
  const files = 'workbench.view.extension.rocketbrain-database-files';
  const native = 'workbench.view.explorer';
  const workbench = createWorkbench('datagrip', false, 1, [[0, native]]);
  await flush();
  assert.equal(workbench.visible.get(0), database);
  assert.equal(workbench.visible.get(2), files);
  workbench.activateNativeExplorer(); await flush();
  assert.equal(workbench.visible.get(0), database);
  assert.equal(workbench.visible.get(2), files);

  workbench.visible.set(0, native);
  workbench.updateContext('isWorkspaceTrusted', false); await flush();
  workbench.visible.set(0, native);
  workbench.updateContext('isWorkspaceTrusted', true); await flush();
  assert.equal(workbench.visible.get(0), database);

  workbench.button('Files').click(); await flush();
  assert.equal(workbench.visible.has(2), false);
  workbench.visible.set(0, native);
  await workbench.commands.executeCommand('rocketbrain.desktop.captureCurrentLayout');
  const key = 'rocketbrain.workbench.layoutState.database';
  const saved = JSON.parse(workbench.profileStorage.get(key));
  assert.equal(saved.visible.sidebar, database);
  saved.visible.sidebar = native;
  workbench.profileStorage.set(key, JSON.stringify(saved));
  const restarted = createWorkbench('datagrip', false, 1, [[0, native]], { profileStorage: workbench.profileStorage });
  await flush();
  assert.equal(restarted.visible.get(0), database);
  assert.equal(restarted.visible.has(2), false);
  restarted.button('Database Explorer').click(); await flush();
  assert.equal(restarted.visible.has(0), false);
  restarted.activateNativeExplorer(); await flush();
  assert.equal(restarted.visible.has(0), false);
  assert.equal(restarted.visible.has(2), false);
  restarted.kinds.set(database, 2);
  restarted.activateNativeExplorer(); await flush();
  assert.notEqual(restarted.visible.get(0), database, 'a moved Database Explorer must stay at its chosen location');
  assert.equal(restarted.kinds.get(database), 2);
  saved.visible.sidebar = files;
  saved.locations[files] = saved.viewLocations['rocketbrain.dbFiles'] = 0;
  workbench.profileStorage.set(key, JSON.stringify(saved));
  const custom = createWorkbench('datagrip', false, 1, [[0, native]], { profileStorage: workbench.profileStorage });
  await flush(); custom.activateNativeExplorer(); await flush();
  assert.equal(custom.visible.get(0), files, 'the user chose the Files tool in the left dock');
  assert.equal(custom.visible.has(2), false);
});

test('Java Project stays active when the native Explorer resumes and an older snapshot restores', async () => {
  const first = createWorkbench('intellij');
  await flush();
  first.activateNativeExplorer();
  await flush();
  assert.equal(first.visible.get(0), 'workbench.view.extension.rocketbrain');

  await first.commands.executeCommand('workbench.action.moveSideBarRight');
  first.visible.set(0, 'workbench.view.explorer');
  await first.commands.executeCommand('rocketbrain.desktop.captureCurrentLayout');
  const saved = JSON.parse(first.profileStorage.get('rocketbrain.workbench.layoutState.java'));
  assert.equal(saved.visible.sidebar, 'workbench.view.extension.rocketbrain');
  saved.visible.sidebar = 'workbench.view.explorer';
  first.profileStorage.set('rocketbrain.workbench.layoutState.java', JSON.stringify(saved));

  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.explorer']], { profileStorage: first.profileStorage });
  await flush();
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(restored.sidebarPosition, 1);

  restored.kinds.set('workbench.view.extension.rocketbrain', 2);
  restored.activateNativeExplorer();
  await flush();
  assert.equal(restored.visible.get(0), 'workbench.view.explorer',
    'Explorer remains available if Project was deliberately moved to the other side');
});

test('dragging a tool button exposes edge targets and moves the selected tool only', async () => {
  const workbench = createWorkbench('intellij');
  const { button, documentListeners, kinds, moveCalls, profileStorage, root } = workbench;
  await flush();
  const project = button('Project');
  assert.equal(project.draggable, true);
  const initialMoves = moveCalls.length;
  const data = [];
  project.listeners.get('dragstart')({ dataTransfer: { setData: (...args) => data.push(args) } });
  const overlay = () => root.children.find(child => child.className === 'rb-tool-drop-overlay');
  assert.deepEqual(data, [['application/x-rocketbrain-tool-window', 'workbench.view.extension.rocketbrain']]);
  assert.deepEqual(overlay().children.map(child => child.textContent), ['Left', 'Right', 'Top', 'Bottom']);
  documentListeners.get('keydown')({ key: 'Escape' });
  assert.equal(overlay(), undefined);
  assert.equal(moveCalls.length, initialMoves);

  project.listeners.get('dragstart')({ dataTransfer: { setData() {} } });
  const right = overlay().children.find(child => child.className.includes('rb-tool-drop-right'));
  let accepted = false;
  right.listeners.get('dragover')({ preventDefault() { accepted = true; }, stopPropagation() {}, dataTransfer: {} });
  assert.equal(accepted, true);
  right.listeners.get('drop')({ preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(overlay(), undefined);
  assert.deepEqual(moveCalls.at(-1), ['container', 'workbench.view.extension.rocketbrain', 2]);
  assert.equal(kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java'))
    .locations['workbench.view.extension.rocketbrain'], 2);
});

test('Project Remove from Sidebar closes the tool without moving its peers', async () => {
  const { button, events, kinds, profileStorage, root, toolHeader, visible } = createWorkbench('intellij');
  await flush();
  toolHeader('sidebar').children.find(child => child.className.includes('rb-tool-header-options')).click();
  const menu = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(child => child.children[0]?.textContent === 'Remove from Sidebar').children[0].listeners.get('click')();
  await flush();
  assert.deepEqual(events.at(-1), ['close-container', 'workbench.view.extension.rocketbrain']);
  assert.equal(visible.has(0), false);
  assert.equal(button('Project').hidden, true);
  assert.equal(kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('Hide Active Tool Window closes the focused tool without hiding the shared docking area', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  assert.ok(workbench.events.some(event => event[0] === 'close-container' &&
    event[1] === 'workbench.view.extension.rocketbrain'));
  assert.equal(workbench.events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.sidebar'), false);
  assert.equal(workbench.kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('View and Window menus use the active mode, preserve hidden bars, and restore the default layout', async () => {
  const { button, commands, events, menus, profileStorage, visible } = createWorkbench('intellij');
  const toolMenu = () => menus.filter(({ id }) => id?.id === 'RocketbrainToolWindowsMenu')
    .map(({ item }) => item);
  await flush();
  assert.ok(toolMenu().some(item => item.command.title === 'Project'));
  assert.ok(toolMenu().some(item => item.command.title === 'Database Explorer'));
  assert.ok(menus.some(({ item }) => item.command?.id === 'rocketbrain.desktop.toggleToolWindowBars'));
  assert.ok(menus.some(({ item }) => item.command?.id === 'rocketbrain.desktop.defaultLayout'));

  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden'), 'true');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.activitybar']);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.ok(toolMenu().some(item => item.command.title === 'Database Explorer'));
  assert.equal(toolMenu().some(item => item.command.title === 'Project'), false);
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  const files = toolMenu().find(item => item.command.title === 'Files');
  assert.ok(files);
  await commands.executeCommand(files.command.id);
  assert.equal(visible.has(2), false);
  await commands.executeCommand(files.command.id);
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(events.filter(event => event[0] === 'hidden' && event[1] === false &&
    event[2] === 'workbench.parts.activitybar').length, 1);

  const explorer = toolMenu().find(item => item.command.title === 'Database Explorer');
  await commands.executeCommand(explorer.command.id);
  assert.equal(visible.has(0), false);
  await commands.executeCommand(explorer.command.id);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  await commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === false &&
    event[2] === 'workbench.parts.activitybar'));
});

test('View tool window choices switch with the mode before layout restoration finishes', () => {
  const { menus, root, updateContext } = createWorkbench('intellij');
  const toolChoices = () => menus.filter(({ id }) => id?.id === 'RocketbrainToolWindowsMenu')
    .map(({ item }) => item.command.title);
  assert.ok(toolChoices().includes('Project'));
  assert.ok(toolChoices().includes('Maven'));
  assert.ok(toolChoices().includes('Gradle'));
  updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(root.dataset.rocketbrainMode, 'database');
  assert.ok(toolChoices().includes('Database Explorer'));
  assert.equal(toolChoices().includes('Project'), false);
  assert.equal(toolChoices().includes('Maven'), false);
  assert.equal(toolChoices().includes('Gradle'), false);
  updateContext('rocketbrain.workspaceMode', 'intellij');
  assert.equal(root.dataset.rocketbrainMode, 'java');
  assert.ok(toolChoices().includes('Project'));
  assert.ok(toolChoices().includes('Database Explorer'));
});

test('View keeps its mode-specific tool window submenu without duplicate native tool lists', () => {
  const { menuRegistry, menus } = createWorkbench('intellij');
  const viewCommands = menuRegistry.getMenuItems('view').filter(item => item.command)
    .map(item => item.command.id);
  assert.equal(viewCommands.includes('workbench.view.explorer'), false);
  assert.equal(viewCommands.includes('workbench.view.extension.rocketbrain'), false);
  assert.equal(viewCommands.includes('workbench.panel.output'), false);
  assert.equal(viewCommands.includes('workbench.action.openView'), false);
  assert.ok(menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.java.openProject'));
  assert.equal(menuRegistry.getMenuItems('file').some(item => item.command?.id === 'workbench.action.files.openFolder'), false);
  const database = createWorkbench('datagrip');
  assert.ok(database.menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.db.project.open'));
});

test('Edit exposes Find and Bookmarks routes backed by existing commands', () => {
  const { menus } = createWorkbench('intellij');
  assert.ok(menus.some(row => row.id === 'edit' && row.item.submenu?.id === 'RocketbrainFindMenu'));
  assert.ok(menus.some(row => row.id === 'edit' && row.item.submenu?.id === 'RocketbrainBookmarksMenu'));
  const bookmarks = menus.filter(row => row.id?.id === 'RocketbrainBookmarksMenu')
    .map(row => row.item.command?.id);
  assert.deepEqual(bookmarks, ['rocketbrain.bookmarks.toggle', 'rocketbrain.bookmarks.assign',
    'rocketbrain.bookmarks.show']);
});

test('File > New and Git or VCS route Clone through the same central dialog', async () => {
  const { menus, root, commands, updateContext, events, menuRegistry } = createWorkbench('intellij');
  const menuRows = id => menus.filter(row => (row.id?.id ?? row.id) === id);
  const topLevel = id => menuRows('main').find(row => row.item.submenu?.id === id);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const openFromMenu = async (id, title) => {
    const row = menuRows(id).find(row => row.item.command?.title === title);
    assert.equal(row?.item.command?.id, 'rocketbrain.desktop.cloneRepositoryDialog');
    await commands.executeCommand(row.item.command.id);
    await flush();
    const dialog = descendants(root).find(element => element.className === 'rb-clone-dialog');
    assert.ok(dialog, `${title} opens the central Clone dialog`);
    descendants(dialog).find(element => element.attributes.get('aria-label') === 'Close').click();
  };

  assert.ok(menuRows('file').some(row => row.item.submenu?.id === 'RocketbrainFileNewMenu'));
  assert.equal(menuRows('file').some(row => row.item.command?.id === 'rocketbrain.desktop.cloneRepositoryDialog'), false,
    'Project from Version Control belongs under File > New');
  assert.equal(menuRows('RocketbrainFileNewMenu').some(row =>
    row.item.command?.id === 'workbench.action.files.newUntitledFile'), true);
  const filteredFileMenu = menuRegistry.getMenuItems('file');
  assert.equal(filteredFileMenu.some(item => item.command?.id === 'workbench.action.files.newUntitledFile'), false,
    'The native New Text File entry moves under File > New');
  await openFromMenu('RocketbrainFileNewMenu', 'Project from Version Control…');

  assert.ok(topLevel('RocketbrainVcsMenu'));
  assert.equal(topLevel('RocketbrainGitMenu'), undefined);
  await openFromMenu('RocketbrainVcsMenu', 'Get from Version Control…');

  updateContext('gitOpenRepositoryCount', '1');
  assert.equal(topLevel('RocketbrainVcsMenu'), undefined);
  assert.ok(topLevel('RocketbrainGitMenu'));
  await openFromMenu('RocketbrainGitMenu', 'Clone…');

  updateContext('gitOpenRepositoryCount', '0');
  assert.ok(topLevel('RocketbrainVcsMenu'));
  assert.equal(topLevel('RocketbrainGitMenu'), undefined);
  assert.equal(events.filter(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.desktop.cloneRepositoryDialog').length, 3);
});

test('Java Home and File New Clone reuse the project parent across cancel, collision, and retry', async () => {
  const requestedModes = [], cloneDestinations = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneDefaultParent': input => { requestedModes.push(input.productMode); return 'C:\\ConfiguredProjects'; },
    'rocketbrain.cloneRepository': input => {
      cloneDestinations.push(input.destination); return { status: 'failed', code: 'destination-exists' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const homeClone = descendants(workbench.homeSidebar)
    .find(element => element.attributes.get('aria-label') === 'Clone Repository');
  homeClone.click(); await flush(); await flush();
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  assert.equal(field('Clone into').value, 'C:\\ConfiguredProjects\\ledger');
  action('Clone').click(); await flush(); await flush();
  assert.deepEqual(cloneDestinations, ['C:\\ConfiguredProjects\\ledger']);
  assert.equal(field('Clone into').value, cloneDestinations[0]);
  assert.match(descendants(dialog()).find(element => element.className === 'rb-clone-status').textContent,
    /destination already exists/i);
  field('Clone into').value = 'D:\\Manual\\ledger'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.deepEqual(cloneDestinations, ['C:\\ConfiguredProjects\\ledger', 'D:\\Manual\\ledger']);
  assert.equal(field('Clone into').value, 'D:\\Manual\\ledger');
  action('Cancel').click();
  assert.equal(dialog(), undefined);
  const fileNew = workbench.menus.find(row => row.id?.id === 'RocketbrainFileNewMenu' &&
    row.item.command?.title === 'Project from Version Control…');
  assert.equal(fileNew?.item.command?.id, 'rocketbrain.desktop.cloneRepositoryDialog');
  await workbench.commands.executeCommand(fileNew.item.command.id); await flush(); await flush();
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  assert.equal(field('Clone into').value, 'C:\\ConfiguredProjects\\ledger');
  assert.deepEqual(requestedModes, ['intellij', 'intellij']);
  action('Cancel').click();
});

test('a late Clone default cannot replace a typed or browsed destination, and DataGrip requests its own mode', async () => {
  const pending = [], requests = [], pickerRequests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneDefaultParent': input => {
      requests.push(input.productMode); return new Promise(resolve => { pending.push(resolve); });
    },
    'rocketbrain.pickCloneDestination': input => { pickerRequests.push(input); return 'D:\\PickedProjects'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'D:\\Typed\\ledger'; field('Clone into').listeners.get('input')();
  pending[0]('C:\\ConfiguredProjects'); await flush();
  assert.equal(field('Clone into').value, 'D:\\Typed\\ledger');
  action('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  field('Choose parent folder').click(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(pickerRequests)), [{ productMode: 'intellij', currentParent: '' }]);
  assert.equal(field('Clone into').value, 'D:\\PickedProjects\\ledger');
  pending[1]('C:\\ConfiguredProjects'); await flush();
  assert.equal(field('Clone into').value, 'D:\\PickedProjects\\ledger');
  action('Cancel').click();
  assert.deepEqual(requests, ['intellij', 'intellij']);

  let dataGripMode;
  const database = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.cloneDefaultParent': input => { dataGripMode = input.productMode; return 'C:\\LegacyProjects'; }
  } });
  await database.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog'); await flush();
  assert.equal(dataGripMode, 'datagrip');
  const dataGripDialog = descendants(database.root).find(element => element.className === 'rb-clone-dialog');
  const dataGripField = label => descendants(dataGripDialog).find(element => element.attributes.get('aria-label') === label);
  dataGripField('URL').value = 'https://example.invalid/team/ledger.git';
  dataGripField('URL').listeners.get('input')();
  assert.equal(dataGripField('Clone into').value, 'C:\\LegacyProjects\\ledger');
});

test('Clone dialog shows publish retries instead of a stale checkout status', async () => {
  let finishClone;
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneRepository': () => new Promise(resolve => { finishClone = resolve; }),
    'rocketbrain.cloneStatus': () => ({ phase: 'publish', retry: 2 })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  field('URL').value = 'https://example.invalid/team/project.git';
  field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\project';
  field('Clone into').listeners.get('input')();
  action('Clone').click();
  await flush();
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.equal(status.textContent, 'Finishing clone…');
  finishClone({ status: 'cancelled' });
  await flush();
});

test('File > New opens the existing-sources branch dialog and keeps Cancel local', async () => {
  const workbench = createWorkbench('intellij');
  const menu = () => workbench.menus.find(row => (row.id?.id ?? row.id) === 'RocketbrainFileNewMenu' &&
    row.item.command?.id === 'rocketbrain.java.projectFromExistingSources');
  assert.equal(menu()?.item.command?.title, 'Project from Existing Sources…');
  const moduleMenu = workbench.menus.find(row => (row.id?.id ?? row.id) === 'RocketbrainFileNewMenu' &&
    row.item.command?.id === 'rocketbrain.java.moduleFromExistingSources');
  assert.equal(moduleMenu?.item.command?.title, 'Module from Existing Sources…');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\source-app', models: [
    { file: 'pom.xml', model: 'maven', label: 'Maven' },
    { file: '.project', model: 'eclipse', label: 'Eclipse project' }
  ] };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  let dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  assert.equal(dialog.attributes.get('aria-label'), 'Project from Existing Sources');
  const radios = descendants(dialog).filter(element => element.tag === 'input');
  assert.equal(radios.length, 4);
  assert.equal(radios[0].checked, true);
  assert.equal(radios[1].checked, true);
  const button = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(button('Create'), 'Maven and Gradle external models create the reviewed project');
  button('Cancel').click();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(descendants(workbench.root).some(element => element.className === 'rb-existing-sources-dialog'), false);
  assert.equal(workbench.events.some(event => event[1] === 'vscode.openFolder'), false);

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  const second = descendants(dialog).filter(element => element.tag === 'input');
  second[3].checked = true; second[0].checked = false;
  second[3].listeners.get('change')();
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Next').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'selected', branch: 'sources' });

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  const third = descendants(dialog).filter(element => element.tag === 'input');
  third[1].checked = false; third[2].checked = true;
  third[2].listeners.get('change')();
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Next').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)),
    { status: 'selected', branch: 'external', file: '.project', model: 'eclipse' });

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  let prevented = false;
  dialog.listeners.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  assert.equal((await pending).status, 'cancelled');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(menu(), undefined);
});

test('existing-sources configuration keeps Name, Location and Format through Back and returns checked source roots', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\source-app', name: 'source-app', sourceRoots: [
    { relative: 'src/main/java', role: 'main source' },
    { relative: 'src/test/java', role: 'test source' }
  ] };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  let dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  assert.equal(dialog.attributes.get('aria-label'), 'Project from Existing Sources');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.equal(field('Name').value, 'source-app');
  assert.equal(field('Location').value, request.path);
  assert.equal(field('Format').value, 'directory');
  field('Name').value = 'Standalone';
  field('Location').value = 'C:\\Projects\\standalone';
  field('Format').value = 'file';
  action('Next').click();
  const sourcePage = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Source roots');
  assert.equal(sourcePage.hidden, false);
  action('Back').click();
  assert.equal(sourcePage.hidden, true);
  assert.equal(field('Name').value, 'Standalone');
  assert.equal(field('Format').value, 'file');
  action('Next').click();
  field('src/test/java').checked = false;
  action('Next').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), {
    status: 'selected', name: 'Standalone', location: 'C:\\Projects\\standalone',
    format: 'file', sourceRoots: ['src/main/java']
  });

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const back = descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Back');
  back.click();
  assert.equal((await pending).status, 'back');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const cancel = descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Cancel');
  cancel.click();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(workbench.events.some(event => event[1] === 'vscode.openFolder'), false);
});

test('existing-sources collision asks Yes, No or Cancel before advancing the wizard', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\source-app', name: 'source-app', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [], sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }],
    existingMetadata: { paths: ['.idea', 'legacy.iml', 'api/nested.iml'], fingerprint: 'a'.repeat(64) } };
  const dialog = () => descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const popup = () => descendants(workbench.root).find(element =>
    element.attributes.get('aria-label') === 'Existing project metadata');
  const action = (root, label) => descendants(root).find(element =>
    element.tag === 'button' && element.textContent === label);
  const page = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  action(dialog(), 'Next').click(); await flush();
  assert.equal(popup().attributes.get('role'), 'alertdialog');
  assert.match(descendants(popup()).find(element => /legacy\.iml/.test(element.textContent))?.textContent, /recovery copy/);
  assert.match(descendants(popup()).find(element => /nested\.iml/.test(element.textContent))?.textContent, /api\/nested\.iml/);
  action(popup(), 'No').click(); await flush();
  assert.equal(popup(), undefined);
  assert.notEqual(page('Project name and location').hidden, true);
  const format = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Format');
  format.value = 'file'; action(dialog(), 'Next').click(); await flush();
  assert.equal(popup(), undefined);
  assert.ok(descendants(dialog()).some(element => /Choose directory-based format/.test(element.textContent)));
  format.value = 'directory';
  action(dialog(), 'Next').click(); await flush();
  action(popup(), 'Yes').click(); await flush();
  assert.equal(page('Source roots').hidden, false);
  for (let index = 0; index < 4; index++) action(dialog(), 'Next').click();
  action(dialog(), 'Create').click();
  const chosen = await pending;
  assert.equal(chosen.replaceExistingMetadata, true);
  assert.equal(chosen.existingMetadataFingerprint, 'a'.repeat(64));

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush(); action(dialog(), 'Next').click(); await flush();
  action(popup(), 'Cancel').click();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(popup(), undefined);
});

test('existing-sources creation reviews libraries, module, SDK and frameworks with Back preserving choices', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', {
    path: 'C:\\Projects\\source-app', name: 'source-app', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [{ relative: 'lib/api.jar', size: 12 }],
    sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }]
  });
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const page = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  field('Name').value = 'Standalone';
  action('Next').click();
  assert.equal(page('Source roots').hidden, false);
  action('Next').click();
  assert.equal(page('Libraries').hidden, false);
  field('Library lib/api.jar').checked = true;
  action('Next').click();
  assert.equal(page('Modules').hidden, false);
  field('Module name').value = 'Core';
  action('Next').click();
  assert.equal(page('SDK').hidden, false);
  action('Back').click();
  assert.equal(field('Module name').value, 'Core');
  action('Back').click();
  assert.equal(field('Library lib/api.jar').checked, true);
  action('Next').click();
  action('Next').click();
  assert.equal(field('Project SDK').value, '0');
  action('Next').click();
  assert.equal(page('Frameworks').hidden, false);
  assert.equal(action('Create')?.textContent, 'Create');
  action('Create').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), {
    status: 'selected', name: 'Standalone', location: 'C:\\Projects\\source-app',
    format: 'directory', sourceRoots: ['src/main/java'], create: true,
    libraries: ['lib/api.jar'], moduleName: 'Core', output: '.rocketbrain-out',
    sdk: { name: 'JavaSE-25', path: 'C:\\JDK\\25' }, frameworks: []
  });
});

test('existing-sources Frameworks selection is preserved through Back and committed only on Create', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\spring-source', name: 'spring-source', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [], sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }],
    frameworkCandidates: [{ id: 'spring', label: 'Spring', incomplete: false,
      files: [{ relative: 'src/main/java/AppConfig.java', kind: 'spring-configuration-java',
        sha256: 'a'.repeat(64) }] }] };
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  for (let index = 0; index < 5; index++) action('Next').click();
  assert.equal(field('Framework Spring').disabled, false);
  assert.equal(field('Framework Spring').checked, false);
  field('Framework Spring').checked = true;
  assert.ok(descendants(dialog).some(element => element.textContent === 'Java configuration'));
  field('Group configuration files by Type').checked = false;
  field('Group configuration files by Directory').checked = true;
  field('Group configuration files by Directory').listeners.get('change')();
  assert.ok(descendants(dialog).some(element => element.textContent === 'src/main/java'));
  action('Back').click();
  action('Next').click();
  assert.equal(field('Framework Spring').checked, true);
  action('Create').click();
  assert.deepEqual((await pending).frameworks, ['spring']);

  const cancelled = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  const nextDialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const nextField = label => descendants(nextDialog).find(element => element.attributes.get('aria-label') === label);
  const nextAction = label => descendants(nextDialog).find(element => element.tag === 'button' && element.textContent === label);
  for (let index = 0; index < 5; index++) nextAction('Next').click();
  assert.equal(nextField('Framework Spring').checked, false);
  nextField('Framework Spring').checked = true;
  nextAction('Cancel').click();
  assert.equal((await cancelled).status, 'cancelled');
});

test('existing-sources Frameworks page does not claim no support after an incomplete scan', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\large-source', name: 'large-source', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [], sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }],
    frameworkCandidates: [], frameworkScanIncomplete: true };
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  for (let index = 0; index < 5; index++) action('Next').click();
  const page = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Frameworks');
  assert.equal(page.hidden, false);
  assert.ok(descendants(page).some(element => /framework scan was incomplete/i.test(element.textContent)));
  assert.equal(descendants(page).some(element =>
    /No supported framework configuration was detected/.test(element.textContent)), false);
  action('Cancel').click();
  assert.equal((await pending).status, 'cancelled');
});

test('existing-sources wizard splits physical source folders and accepts a newly picked SDK', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.existingSources.pickSdk': request => {
      assert.equal(request.reviewId, 'a'.repeat(64));
      return { name: 'JavaSE-25', path: 'C:\\JDK\\25' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', {
    path: 'C:\\Projects\\multi', name: 'multi', creation: true, reviewId: 'a'.repeat(64),
    sourceRoots: [
      { relative: 'api/src/main/java', role: 'main source', moduleRoot: 'api' },
      { relative: 'worker/src/main/java', role: 'main source', moduleRoot: 'worker' }
    ], libraryCandidates: [], sdkChoices: []
  });
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  action('Next').click(); action('Next').click(); action('Next').click();
  const split = descendants(dialog).find(element => element.tag === 'input' && element.value === 'separate');
  const merged = descendants(dialog).find(element => element.tag === 'input' && element.value === 'one');
  assert.equal(split.disabled, false);
  merged.checked = false; split.checked = true; split.listeners.get('change')();
  field('api module name').value = 'Api';
  field('api module name').listeners.get('input')();
  field('api output directory').value = 'target/classes';
  field('worker module name').value = 'Worker';
  field('worker module name').listeners.get('input')();
  assert.equal(field('worker depends on Api (api)').value, 'api');
  field('worker depends on Api (api)').checked = true;
  field('api depends on Worker (worker)').checked = true;
  action('Next').click();
  assert.equal(descendants(dialog).find(element => element.attributes.get('aria-label') === 'Modules').hidden, false);
  assert.match(descendants(dialog).find(element => element.attributes.get('role') === 'alert').textContent, /cycle/);
  field('api depends on Worker (worker)').checked = false;
  action('Back').click();
  assert.equal(descendants(dialog).find(element => element.attributes.get('aria-label') === 'Libraries').hidden, false);
  action('Next').click();
  assert.equal(field('worker depends on Api (api)').checked, true);
  action('Next').click();
  assert.equal(field('Project SDK').value, '');
  action('Add SDK…').click();
  await flush();
  assert.equal(field('Project SDK').value, '0');
  action('Next').click(); action('Create').click();
  const selected = await pending;
  assert.equal(selected.status, 'selected');
  assert.deepEqual(JSON.parse(JSON.stringify(selected.modules)), [
    { root: 'api', name: 'Api', sourceRoots: ['api/src/main/java'],
      output: 'target/classes', dependsOn: [] },
    { root: 'worker', name: 'Worker', sourceRoots: ['worker/src/main/java'],
      output: '.rocketbrain-out', dependsOn: ['api'] }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(selected.sdk)), { name: 'JavaSE-25', path: 'C:\\JDK\\25' });
});

test('Run menu and the run widget open Run/Debug Configurations with the chosen configuration', async () => {
  const calls = [];
  const model = { sessionId: 'run-session', selectedId: 'cfg-1', restricted: false, root: 'C:\\project',
    configurations: [{ id: 'cfg-1', type: 'application', name: 'Main', folder: '', shared: null, values: { mainClass: 'demo.Main', projectUri: 'file:///project', module: 'project', steps: [], activate: true } }],
    templates: {}, projects: [{ uri: 'file:///project', name: 'project', tool: 'maven', jdk: 'C:\\jdk', root: 'C:\\project', buildOnly: false }], jdks: [] };
  const externalCommands = {
    'rocketbrain.java.runWidget.state': () => runState({ configurations: [{ id: 'cfg-1', name: 'Main', type: 'application' }], selected: 'cfg-1' }),
    'rocketbrain.java.runConfigDialog.open': request => { calls.push(['open', JSON.parse(JSON.stringify(request ?? {}))]); return structuredClone(model); },
    'rocketbrain.java.runConfigDialog.action': request => { calls.push([request.action, request.sessionId]); return request.action === 'check' ? {} : true; }
  };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  await flush();
  const menu = workbench.menus.find(row => row.id === 'run' && row.item.command?.title === 'Edit Configurations…');
  assert.equal(menu?.item.command?.id, 'rocketbrain.desktop.runConfigurationsDialog');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => /(^| )rb-runc( |$)/.test(element.className));
  void workbench.commands.executeCommand(menu.item.command.id);
  await flush(); await flush();
  assert.ok(dialog());
  assert.deepEqual(calls[0], ['open', {}]);
  dialog().listeners.get('keydown')({ key: 'Escape', target: dialog(), preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls.at(-1), ['close', 'run-session']);
  // The widget's list ends with Edit Configurations…, which opens the same dialog on the configuration it shows.
  workbench.button('Main, Run / Debug Configurations').click(); await flush();
  const popup = descendants(workbench.root).find(element => element.className === 'rb-run-popup');
  descendants(popup).filter(element => element.className.includes('rb-run-popup-row')).at(-1).listeners.get('click')({});
  await flush(); await flush();
  assert.deepEqual(calls.filter(row => row[0] === 'open').map(row => row[1]), [{}, { selectedId: 'cfg-1' }]);
  assert.ok(dialog());
});

test('Run and Debug start what the run widget shows, and Ctrl+Shift+F10 keeps the source in front', async () => {
  const runs = [], workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.runWidget.state': () => runState({ configurations: [{ id: 'server', name: 'Server', type: 'application' }, { id: 'cases', name: 'Cases', type: 'junit', temporary: true }] }),
    'rocketbrain.java.runWidget.run': request => { runs.push(JSON.parse(JSON.stringify(request))); },
  } });
  await flush();
  assert.ok(workbench.button('Current File, Run / Debug Configurations'));
  workbench.button("Debug 'Main.java'").click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.runSelected');
  const state = runState({ configurations: [{ id: 'cases', name: 'Cases', type: 'junit', temporary: true }], selected: 'cases', file: null, context: null });
  await workbench.commands.executeCommand('rocketbrain.desktop.runWidget.update', state);
  assert.ok(workbench.button('Cases, Run / Debug Configurations'));
  workbench.button("Run 'Cases'").click(); await flush();
  assert.deepEqual(runs, [{ id: null, debug: true }, { id: null, debug: false }, { id: 'cases', debug: false }]);
  assert.equal(workbench.contextValue('rocketbrain.runnableFile'), false);
  // With nothing to run neither the buttons nor their keys do anything.
  await workbench.commands.executeCommand('rocketbrain.desktop.runWidget.update', runState({ file: { name: 'Dates.java', runnable: false }, context: null }));
  assert.equal(workbench.button('The file in the editor is not runnable').disabled, true);
  await workbench.commands.executeCommand('rocketbrain.desktop.runSelected');
  await workbench.commands.executeCommand('rocketbrain.desktop.debugSelected');
  assert.equal(runs.length, 3);
});

test('The run rows of the Run menu and of the editor menu name what they start', async () => {
  const settings = { activeEditor: { resource: { scheme: 'file', path: '/project/src/Main.java', toString: () => 'file:///project/src/Main.java' } }, externalCommands: {
    'rocketbrain.java.runWidget.state': () => runState({ configurations: [{ id: 'server', name: 'Server', type: 'application' }], selected: 'server' }) } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  const titles = id => [...new Set(workbench.menuRegistry.getMenuItems(id).map(item => item.command?.title).filter(title => typeof title === 'string' && /^(Run|Debug|Stop|The file)\b/u.test(title)))];
  const off = (id, title) => { const item = workbench.menuRegistry.getMenuItems(id).find(row => row.command?.title === title); return item.command.precondition?.evaluate({ getValue: key => workbench.contextValue(key) }) === false; };
  const menu = () => titles('run').filter(title => !/…|Background|Profiler/u.test(title));
  assert.deepEqual(menu(), ["Run 'Server'", "Debug 'Server'", "Run 'Server' with Coverage", 'Stop']);
  assert.deepEqual(titles('editor-context').slice(0, 2), ["Run 'Main.main()'", "Debug 'Main.main()'"]);
  await workbench.commands.executeCommand('rocketbrain.desktop.runWidget.update', runState({ context: { name: 'Server', id: 'server' } }));
  assert.deepEqual(menu(), ["Run 'Main.java'", "Debug 'Main.java'", "Run 'Main.java' with Coverage", 'Stop']);
  assert.deepEqual(titles('editor-context').slice(0, 2), ["Run 'Server'", "Debug 'Server'"]);
  await workbench.commands.executeCommand('rocketbrain.desktop.runWidget.update', runState({ file: { name: 'Dates.java', runnable: false }, context: null }));
  assert.deepEqual(menu(), ['The file in the editor is not runnable', 'Stop']);
  assert.equal(off('run', 'The file in the editor is not runnable'), true);
});

test('Enterprise account login stays separate from URL cloning and preserves the typed URL and destination', async () => {
  const requests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneRepository': request => { requests.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ status: 'progress', phase: 'connecting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const tab = label => descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === label));
  field('URL').value = 'https://git.example.invalid/group/repo.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\repo'; field('Clone into').listeners.get('input')();
  tab('GitHub Enterprise').click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  assert.equal(field('Enterprise repository URL'), undefined,
    'The Enterprise account form must not offer a direct clone that ignores the typed token');
  assert.equal(action('Clone').disabled, true, 'An Enterprise account must be connected before cloning its repository');
  assert.equal(field('Authentication method'), undefined);
  assert.equal(action('Use GitHub CLI'), undefined);
  assert.equal(action('Use Repository URL…'), undefined);
  assert.equal(descendants(dialog).some(element => element.textContent === 'Remember entered token in this app'), false);
  tab('Repository URL').click();
  assert.equal(tab('Repository URL').attributes.get('aria-selected'), 'true');
  assert.equal(field('URL').value, 'https://git.example.invalid/group/repo.git');
  assert.equal(field('Clone into').value, 'C:\\Projects\\repo');
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].provider, 'url');
  assert.equal(requests[0].credentialMode, undefined);
  assert.equal(requests[0].recurseSubmodules, true);
  assert.equal(requests[0].token, undefined);
  assert.equal(requests[0].server, undefined);
});

test('no-account Enterprise Clone follows the observed Server, Token, scope, Log In order', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const tab = label => descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === label));
  assert.deepEqual(['Repository URL', 'GitHub', 'GitHub Enterprise', 'GitLab'].map(label => Boolean(tab(label))),
    [true, true, true, true]);
  tab('GitHub Enterprise').click();
  const content = descendants(dialog).find(element => element.className === 'rb-clone-content');
  assert.deepEqual(content.children.map(element => element.className), [
    'rb-clone-provider-heading', 'rb-clone-row', 'rb-clone-row', 'rb-clone-hint',
    'rb-clone-button', 'rb-clone-button'
  ]);
  assert.equal(content.children[0].textContent, 'Log In to GitHub Enterprise');
  assert.equal(content.children[1].children[0].textContent, 'Server:');
  assert.equal(content.children[2].children[0].textContent, 'Token:');
  const tokenRow = content.children[2].children[1];
  assert.equal(tokenRow.children[0].attributes.get('aria-label'), 'Token');
  assert.equal(tokenRow.children[0].type, 'password');
  assert.equal(tokenRow.children[1].textContent, 'Generate…');
  assert.match(content.children[3].textContent, /repo, gist, read:org, workflow, read:user, user:email/);
  assert.equal(content.children[4].textContent, 'Log In');
  assert.equal(content.children[4].classList.contains('rb-clone-login'), true);
  assert.equal(content.children[5].textContent, 'Use existing Git credentials or SSH…');
  const footer = descendants(dialog).find(element => element.className === 'rb-clone-actions');
  assert.deepEqual(footer.children.map(element => element.textContent), ['Clone', 'Cancel']);
  assert.equal(footer.children[0].disabled, true);
});

test('Enterprise Log In uses the signed-in GitHub CLI account when no token is entered', async () => {
  const logins = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => {
      logins.push(request);
      return { status: 'connected', accountLabel: 'fixture-user' };
    },
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      return { status: 'listed', repositories: [] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const tab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  tab.click();
  field('Server').value = 'https://ghe.example.invalid'; field('Server').listeners.get('input')();
  assert.equal(field('Token').value, '');
  action('Log In').click();
  await flush(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(logins)), [{ provider: 'githubEnterprise',
    server: 'https://ghe.example.invalid', rememberToken: false, authSource: 'cli' }]);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].server, 'https://ghe.example.invalid');
});

test('Enterprise tab clones a direct HTTPS or SSH URL through Git credentials without account sign-in', async () => {
  const clones = [], logins = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneListRepositories': request => { listings.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Token').value = 'private-fixture-token'; field('Token').listeners.get('input')();
  action('Use existing Git credentials or SSH…').click();
  assert.ok(field('Enterprise repository URL'));
  assert.equal(field('Token'), undefined);
  assert.equal(action('Use account login…') !== undefined, true);
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  for (const [url, server] of [
    ['https://ghe.example.invalid/team/project.git', 'https://ghe.example.invalid'],
    ['git@ghe.example.invalid:team/project.git', 'https://ghe.example.invalid'],
    ['ssh://git@ghe.example.invalid/team/project.git', 'https://ghe.example.invalid'],
    ['ssh://ghe.example.invalid/team/project.git', 'https://ghe.example.invalid'],
    ['octocorp@octocorp.ghe.com:team/project.git', 'https://octocorp.ghe.com'],
    ['ssh://octocorp@octocorp.ghe.com/team/project.git', 'https://octocorp.ghe.com']
  ]) {
    const remote = field('Enterprise repository URL');
    remote.value = url; remote.listeners.get('input')();
    assert.equal(action('Clone').disabled, false, url);
    action('Clone').click(); await flush(); await flush();
    assert.deepEqual({ provider: clones.at(-1).provider, url: clones.at(-1).url,
      server: clones.at(-1).server, credentialMode: clones.at(-1).credentialMode },
    { provider: 'githubEnterprise', url, server, credentialMode: 'git' });
    assert.equal(clones.at(-1).token, undefined);
    assert.equal(clones.at(-1).accountId, undefined);
  }
  for (const invalid of ['https://user@ghe.example.invalid/team/project.git',
    'https://ghe.example.invalid/team/project.git?token=fixture', 'http://ghe.example.invalid/team/project.git',
    'git@octocorp.ghe.com:team/project.git',
    'ssh://octocorp.ghe.com/team/project.git']) {
    const remote = field('Enterprise repository URL');
    remote.value = invalid; remote.listeners.get('input')();
    assert.equal(action('Clone').disabled, true, invalid);
  }
  assert.deepEqual(logins, []);
  assert.deepEqual(listings, []);
  assert.equal(JSON.stringify(clones).includes('private-fixture-token'), false);
});

test('Enterprise direct Git draft and saved account clone remain separate when switching methods', async () => {
  const accountId = 'a'.repeat(64), clones = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Saved', accountId
    }] }),
    'rocketbrain.cloneListRepositories': () => ({ status: 'listed', repositories: [{
      name: 'team/account-project', url: 'https://ghe.example.invalid/team/account-project.git'
    }] }),
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog'); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  action('Use existing Git credentials or SSH…').click();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  const direct = field('Enterprise repository URL');
  direct.value = 'git@ghe.example.invalid:team/direct.git'; direct.listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Use account login…').click(); await flush();
  assert.ok(action('team/account-project'));
  action('team/account-project').click();
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.at(-1).credentialMode, 'account');
  assert.equal(clones.at(-1).accountId, accountId);
  action('Use existing Git credentials or SSH…').click();
  assert.equal(field('Enterprise repository URL').value, 'git@ghe.example.invalid:team/direct.git');
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.at(-1).credentialMode, 'git');
  assert.equal(clones.at(-1).accountId, undefined);
  assert.equal(clones.at(-1).url, 'git@ghe.example.invalid:team/direct.git');
});

test('GitHub Enterprise account repository selected as SSH uses Git key while preserving account browsing', async () => {
  const accountId = 'b'.repeat(64), clones = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Saved', accountId
    }] }),
    'rocketbrain.cloneListRepositories': request => { listings.push(request); return { status: 'listed', repositories: [{
      name: 'team/project', url: 'git@ghe.example.invalid:team/project.git'
    }] }; },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog'); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings.length, 1);
  action('team/project').click();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones[0].credentialMode, 'git');
  assert.equal(clones[0].accountId, undefined);
  assert.equal(clones[0].url, 'git@ghe.example.invalid:team/project.git');
});

test('GitHub SSH preference stages Apply and Cancel in IntelliJ Settings', async () => {
  const key = 'rocketbrain.github.cloneUsingSsh', writes = [];
  const configurationService = {
    keys: () => ({ default: [key] }), inspect: () => ({ defaultValue: false, userValue: undefined }),
    async updateValue(setting, value, target) { writes.push([setting, value, target]); }
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService,
    externalCommands: { 'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [] }) } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element =>
    element.attributes.get('aria-label') === 'Clone git repositories using ssh');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, true, 2]]);
  button('Cancel').click();
});

test('Git Settings Browse and Test use the selected executable while Apply persists the path', async () => {
  const key = 'rocketbrain.git.executablePath', writes = [], checks = [];
  const saved = { value: '' };
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [key] }),
      inspect: () => ({ defaultValue: '', userValue: saved.value }),
      getValue: requested => requested === key ? saved.value : undefined,
      async updateValue(setting, value, target) {
        if (setting === key) { writes.push([setting, value, target]); saved.value = value; }
      }
    },
    fileDialogService: { async showOpenDialog(options) {
      assert.equal(options.title, 'Select Git executable');
      return [{ fsPath: String.raw`C:\Tools\Git\bin\git.exe` }];
    } },
    externalCommands: { 'rocketbrain.git.testExecutable': input => {
      checks.push(input.path); return { status: 'available', version: 'git version 2.51.0' };
    } }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.tag === 'input' &&
    element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'git' });
  assert.equal(field('Path to Git executable').value, '');
  assert.ok(descendants(dialog()).some(element =>
    element.className === 'rb-settings-field rb-settings-git-executable-field'),
    'Git executable field uses the Browse button layout');
  button('Browse…').click(); await flush();
  assert.equal(field('Path to Git executable').value, String.raw`C:\Tools\Git\bin\git.exe`);
  button('Test').click(); await flush();
  assert.deepEqual(checks, [String.raw`C:\Tools\Git\bin\git.exe`]);
  assert.ok(descendants(dialog()).some(element => element.textContent === 'git version 2.51.0'));
  button('Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'git' });
  field('Path to Git executable').value = String.raw`\\wsl$\Ubuntu\usr\bin\git`;
  field('Path to Git executable').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, String.raw`\\wsl$\Ubuntu\usr\bin\git`, 2]]);
  button('Cancel').click();
});

test('Git Settings ignores a delayed Test result after the executable path changes', async () => {
  const key = 'rocketbrain.git.executablePath', calls = [], writes = [];
  let finishFirst;
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [key] }),
      inspect: () => ({ defaultValue: '', userValue: undefined }),
      getValue: () => '',
      async updateValue(setting, value, target) {
        if (setting === key) writes.push([setting, value, target]);
      }
    },
    externalCommands: { 'rocketbrain.git.testExecutable': input => {
      calls.push(input.path);
      return calls.length === 1 ? new Promise(resolve => { finishFirst = resolve; }) :
        { status: 'available', version: 'git version second path' };
    } }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') ===
    'Path to Git executable');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    element.textContent === label);
  const status = () => descendants(dialog()).find(element => element.attributes.get('role') === 'status');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'git' });
  field().value = String.raw`C:\Tools\GitA\git.exe`; field().listeners.get('input')();
  button('Test').click(); await flush();
  assert.deepEqual(calls, [String.raw`C:\Tools\GitA\git.exe`]);
  assert.equal(status().textContent, 'Testing Git…');
  field().value = String.raw`C:\Tools\GitB\git.exe`; field().listeners.get('input')();
  assert.equal(status().textContent, '');
  finishFirst({ status: 'available', version: 'git version first path' }); await flush();
  assert.equal(status().textContent, '', 'a previous path must not appear tested');
  button('Test').click(); await flush();
  assert.deepEqual(calls, [String.raw`C:\Tools\GitA\git.exe`, String.raw`C:\Tools\GitB\git.exe`]);
  assert.equal(status().textContent, 'git version second path');
  button('Cancel').click();
  assert.deepEqual(writes, []);
});

test('Repository URL route clones Enterprise HTTPS with Git Credential Manager without account login', async () => {
  const clones = [], logins = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneListRepositories': request => { listings.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  const urlTab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'Repository URL'));
  enterprise.click();
  assert.ok(field('Token'));
  assert.equal(field('Authentication method'), undefined);
  assert.equal(action('Use GitHub CLI'), undefined);
  urlTab.click();
  assert.equal(field('Token'), undefined);
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  const url = field('URL');
  url.value = 'https://ghe.example.invalid/team/project.git'; url.listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(clones.length, 1);
  assert.equal(clones[0].provider, 'url');
  assert.equal(clones[0].server, undefined);
  assert.equal(clones[0].url, 'https://ghe.example.invalid/team/project.git');
  assert.equal(clones[0].credentialMode, undefined);
  assert.equal(clones[0].accountId, undefined);
  assert.equal(clones[0].token, undefined);
  assert.deepEqual(logins, []);
  assert.deepEqual(listings, []);
});

test('Repository URL route accepts Enterprise SSH remotes with the configured Git key', async () => {
  const clones = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  const enterRemote = value => {
    const input = field('URL');
    input.value = value; input.listeners.get('input')();
    return action('Clone').disabled;
  };
  assert.equal(enterRemote('git@ghe.example.invalid:team/project.git'), false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(enterRemote('ssh://git@ghe.example.invalid/team/project.git'), false);
  action('Clone').click();
  await flush(); await flush();
  assert.deepEqual(clones.map(item => [item.provider, item.url, item.credentialMode, item.token]), [
    ['url', 'git@ghe.example.invalid:team/project.git', undefined, undefined],
    ['url', 'ssh://git@ghe.example.invalid/team/project.git', undefined, undefined]
  ]);
});

test('Enterprise host and HTTPS server forms enable token generation and identify the same account', async () => {
  for (const server of ['ghe.example.invalid', 'https://ghe.example.invalid']) {
    const logins = [], listings = [], clones = [], opened = [];
    const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
      'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
      'rocketbrain.cloneAuthenticate': request => {
        logins.push(request); return { status: 'connected', accountLabel: 'Team' };
      },
      'rocketbrain.cloneListRepositories': request => {
        listings.push(request); return { status: 'listed', repositories: [
          { name: 'team/project', url: 'https://ghe.example.invalid/team/project.git' }
        ] };
      },
      'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
      'rocketbrain.cloneStatus': () => ({ phase: 'starting' }),
      'vscode.open': uri => { opened.push(uri.toString()); }
    } });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
      descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
    enterprise.click();
    field('Server').value = 'http://ghe.example.invalid'; field('Server').listeners.get('input')();
    assert.equal(action('Generate…').disabled, true);
    field('Server').value = server; field('Server').listeners.get('input')();
    assert.equal(action('Generate…').disabled, false);
    action('Generate…').click(); await flush();
    assert.deepEqual(opened, ['https://ghe.example.invalid/settings/tokens/new']);
    field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
    action('Log In').click(); await flush(); await flush(); await flush();
    assert.equal(logins[0].server, 'https://ghe.example.invalid');
    assert.equal(logins[0].token, 'fixture-token');
    assert.equal(listings[0].server, 'https://ghe.example.invalid');
    action('team/project').click();
    field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
    assert.equal(action('Clone').disabled, false);
    action('Clone').click(); await flush(); await flush();
    assert.equal(clones.length, 1);
    assert.equal(clones[0].server, 'https://ghe.example.invalid');
    assert.equal(clones[0].url, 'https://ghe.example.invalid/team/project.git');
    assert.equal(clones[0].token, undefined, 'token stays in the account authentication command');
    assert.equal(JSON.stringify(clones).includes('fixture-token'), false);
  }
});

test('Enterprise login draft never passes its server or token into Repository URL clones', async () => {
  const remotes = ['https://ghe.example.invalid/team/project.git',
    'git@ghe.example.invalid:team/project.git', 'ssh://git@ghe.example.invalid/team/project.git'];
  for (const server of ['ghe.example.invalid', 'https://ghe.example.invalid']) {
    const clones = [];
    const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
      'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
      'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
      'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
    } });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
      descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
    const urlTab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
      descendants(element).some(child => child.textContent === 'Repository URL'));
    enterprise.click();
    field('Server').value = server; field('Server').listeners.get('input')();
    field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
    urlTab.click();
    field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
    const remote = field('URL');
    for (const url of remotes) {
      remote.value = url; remote.listeners.get('input')();
      assert.equal(action('Clone').disabled, false, `must accept ${url} from Repository URL`);
      action('Clone').click(); await flush(); await flush();
    }
    assert.deepEqual(clones.map(item => item.url), remotes);
    assert.ok(clones.every(item => item.provider === 'url' && item.server === undefined &&
      item.credentialMode === undefined && item.token === undefined && item.accountId === undefined));
    assert.equal(JSON.stringify(clones).includes('fixture-token'), false);
  }
});

test('Repository URL clone stays separate from a saved Enterprise account selection', async () => {
  const clones = [], listings = [];
  const accountId = 'a'.repeat(64);
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Saved', accountId
    }] }),
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      return { status: 'listed', repositories: [{
        name: 'team/project', url: 'https://ghe.example.invalid/team/project.git'
      }] };
    },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  const urlTab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'Repository URL'));
  field('URL').value = 'git@ghe.example.invalid:team/other.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  enterprise.click();
  await flush(); await flush();
  action('team/project').click();
  urlTab.click();
  assert.equal(field('URL').value, 'git@ghe.example.invalid:team/other.git');
  const listsBeforeClone = listings.length;
  action('Clone').click();
  await flush(); await flush();
  assert.equal(listings.length, listsBeforeClone);
  assert.equal(clones[0].provider, 'url');
  assert.equal(clones[0].credentialMode, undefined);
  assert.equal(clones[0].accountId, undefined);
  enterprise.click();
  assert.equal(field('Authentication method'), undefined);
  assert.ok(action('team/project'));
  assert.equal(action('Clone').disabled, false);
  const submodules = field('Clone submodules');
  assert.equal(submodules.checked, true);
  submodules.checked = false;
  submodules.listeners.get('change')();
  action('Clone').click();
  await flush(); await flush();
  assert.equal(clones[1].credentialMode, 'account');
  assert.equal(clones[1].accountId, accountId);
  assert.equal(clones[1].recurseSubmodules, false);
});

test('Clone dialog defaults to submodules and can send an explicit opt-out', async () => {
  const requests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneRepository': request => { requests.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const submodules = field('Clone submodules');
  assert.ok(submodules);
  assert.equal(submodules.checked, true);
  field('URL').value = 'https://example.invalid/team/repo.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\repo'; field('Clone into').listeners.get('input')();
  action('Clone').click();
  await flush(); await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].recurseSubmodules, true);
  field('Clone submodules').checked = false;
  field('Clone submodules').listeners.get('change')();
  action('Clone').click();
  await flush(); await flush();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].recurseSubmodules, false);
});

test('Enterprise login warns when repository search is incomplete', async () => {
  const logins = [], listings = [], clones = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request); return { status: 'connected', accountLabel: 'Team' }; },
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      if (request.query) return { status: 'listed', searched: true, truncated: false,
        repositories: [{ name: 'team/late-project', url: 'https://git.example.invalid/team/late-project.git' }] };
      return { status: 'listed', truncated: true,
        repositories: [{ name: 'team/service', url: 'https://git.example.invalid/team/service.git' }] };
    },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ status: 'progress', phase: 'connecting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  field('URL').value = 'https://git.example.invalid/team/previous.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\manual-target'; field('Clone into').listeners.get('input')();
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  assert.equal(descendants(dialog).some(element => element.className === 'rb-clone-remember-token'), false);
  action('Log In').click();
  await flush(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(logins)), [{
    provider: 'githubEnterprise', server: 'https://git.example.invalid',
    token: 'fixture-token', rememberToken: true
  }]);
  assert.equal(listings.length, 1);
  assert.ok(descendants(dialog).some(element => element.className.includes('rb-clone-repository-truncated') &&
    element.textContent.includes('search this server')));
  assert.ok(action('Use Repository URL…'));
  field('Search repositories').value = 'late-project'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 390)); await flush();
  assert.equal(listings.length, 2);
  assert.equal(listings[1].query, 'late-project');
  assert.ok(action('team/late-project'), 'server search must expose a repository absent from the loaded list');
  action('team/late-project').click();
  assert.equal(field('Clone into').value, 'C:\\Projects\\manual-target');
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(clones.length, 1);
  assert.equal(clones[0].provider, 'githubEnterprise');
  assert.equal(clones[0].url, 'https://git.example.invalid/team/late-project.git');
  assert.equal(clones[0].credentialMode, 'account');
  assert.equal(clones[0].recurseSubmodules, true);
  assert.equal(clones[0].token, undefined, 'The token stays in the backend account session');
  action('Use Repository URL…').click();
  assert.equal(field('URL').value, 'https://git.example.invalid/team/previous.git',
    'Selecting an Enterprise repository must not replace the URL tab draft');
  assert.equal(field('Clone into').value, 'C:\\Projects\\manual-target');
});

test('Enterprise repository dialog loads later pages without duplicating earlier entries', async () => {
  const pages = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Team' }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      pages.push(request);
      const first = { name: 'team/first', url: 'https://ghe.example.invalid/team/first.git' };
      return request.page === 2 ? { status: 'listed', page: 2, repositories: [first,
        { name: 'team/later', url: 'https://ghe.example.invalid/team/later.git' }] } :
        { status: 'listed', page: 1, nextPage: 2, truncated: true, repositories: [first] };
    },
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.ok(action('Load more'));
  action('Load more').click(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(pages)), [
    { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' },
    { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', page: 2 },
  ]);
  assert.equal(descendants(dialog).filter(element => element.tag === 'button' && element.textContent === 'team/first').length, 1);
  assert.ok(action('team/later'));
  assert.equal(action('Load more'), undefined);
});

test('Enterprise clone keeps two users on one server distinct through list, search, page, and clone', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), secondId = 'b'.repeat(64);
  const requests = [], clones = [];
  const first = { name: 'team/first', url: `${server}/team/first.git` };
  const second = { name: 'team/second', url: `${server}/team/second.git` };
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server, accountLabel: 'Second', accountId: secondId }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      requests.push(request);
      if (request.query) return { status: 'listed', searched: true, repositories: [second] };
      if (request.page === 2) return { status: 'listed', page: 2, repositories: [second] };
      return { status: 'listed', page: 1, nextPage: 2, truncated: true,
        repositories: [request.accountId === firstId ? first : second] };
    },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(requests[0].accountId, firstId);
  let accountSelect = field('Account');
  assert.deepEqual(accountSelect.children.map(option => option.value), [firstId, secondId]);
  accountSelect.value = secondId; accountSelect.listeners.get('change')();
  await flush(); await flush();
  assert.equal(requests.at(-1).accountId, secondId);
  assert.ok(action('team/second'));
  assert.equal(action('team/first'), undefined);
  field('Search repositories').value = 'second'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380)); await flush();
  assert.equal(requests.at(-1).accountId, secondId);
  assert.equal(requests.at(-1).query, 'second');
  field('Search repositories').value = ''; field('Search repositories').listeners.get('input')();
  action('Load more').click(); await flush(); await flush();
  assert.equal(requests.at(-1).accountId, secondId);
  assert.equal(requests.at(-1).page, 2);
  action('team/second').click();
  field('Clone into').value = 'C:\\Projects\\second'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.length, 1);
  assert.equal(clones[0].accountId, secondId);
  assert.equal(clones[0].server, server);
});

test('Enterprise clone starts with the project default identity when two users share a server', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), defaultId = 'b'.repeat(64);
  const listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server, accountLabel: 'Default', accountId: defaultId }
    ] }),
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [
      { id: firstId, provider: 'githubEnterprise', server, accountLabel: 'First', defaultForProject: false },
      { id: defaultId, provider: 'githubEnterprise', server, accountLabel: 'Default', defaultForProject: true }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request); return { status: 'listed', repositories: [] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings.length, 1);
  assert.equal(listings[0].accountId, defaultId);
  const accountSelect = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Account');
  assert.equal(accountSelect.value, defaultId);
});

test('Enterprise clone pairs the project default server with its account ID', async () => {
  const firstServer = 'https://first.example.invalid', defaultServer = 'https://default.example.invalid';
  const firstId = 'a'.repeat(64), defaultId = 'b'.repeat(64);
  const listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: firstServer, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server: defaultServer, accountLabel: 'Default', accountId: defaultId }
    ] }),
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [
      { id: firstId, provider: 'githubEnterprise', server: firstServer, accountLabel: 'First', defaultForProject: false },
      { id: defaultId, provider: 'githubEnterprise', server: defaultServer,
        accountLabel: 'Default', defaultForProject: true }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request); return { status: 'listed', repositories: [] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings.length, 1);
  assert.equal(listings[0].server, defaultServer);
  assert.equal(listings[0].accountId, defaultId);
});

test('Enterprise clone ignores a late list after choosing another user on the same server', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), secondId = 'b'.repeat(64);
  let finishFirst;
  const firstList = new Promise(resolve => { finishFirst = resolve; });
  const requests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server, accountLabel: 'Second', accountId: secondId }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      requests.push(request);
      return request.accountId === firstId ? firstList : { status: 'listed', repositories: [
        { name: 'team/current', url: `${server}/team/current.git` }
      ] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush();
  assert.equal(requests[0].accountId, firstId);
  field('Account').value = secondId; action('Use saved account').click();
  await flush(); await flush();
  assert.equal(requests[1].accountId, secondId);
  assert.ok(action('team/current'));
  finishFirst({ status: 'listed', repositories: [{ name: 'team/stale', url: `${server}/team/stale.git` }] });
  await flush();
  assert.ok(action('team/current'));
  assert.equal(action('team/stale'), undefined);
});

test('Enterprise login selects the newly authenticated user ID when another user shares its server', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), secondId = 'b'.repeat(64);
  let accounts = [{ provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId }];
  const listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts }),
    'rocketbrain.cloneAuthenticate': () => {
      accounts = [...accounts, { provider: 'githubEnterprise', server, accountLabel: 'Second', accountId: secondId }];
      return { status: 'connected', accountLabel: 'Second' };
    },
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      return { status: 'listed', repositories: [{ name: 'team/repo', url: `${server}/team/repo.git` }] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings[0].accountId, firstId);
  action('Add account…').click();
  field('Server').value = server; field('Server').listeners.get('input')();
  field('Token').value = 'second-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush(); await flush();
  assert.equal(listings.at(-1).accountId, secondId);
  assert.equal(field('Account').value, secondId);
});

test('Enterprise repository search ignores a late result from the prior query', async () => {
  let completeOld;
  const oldSearch = new Promise(resolve => { completeOld = resolve; });
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Team' }
    ] }),
    'rocketbrain.cloneListRepositories': request => request.query === 'older' ? oldSearch :
      request.query === 'newer' ? { status: 'listed', searched: true,
        repositories: [{ name: 'team/newer', url: 'https://ghe.example.invalid/team/newer.git' }] } :
        { status: 'listed', repositories: [] }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  field('Search repositories').value = 'older'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380));
  field('Search repositories').value = 'newer'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380)); await flush();
  assert.ok(descendants(dialog).some(element => element.tag === 'button' && element.textContent === 'team/newer'));
  completeOld({ status: 'listed', searched: true,
    repositories: [{ name: 'team/older', url: 'https://ghe.example.invalid/team/older.git' }] });
  await flush();
  assert.equal(field('Search repositories').value, 'newer');
  assert.equal(descendants(dialog).some(element => element.tag === 'button' && element.textContent === 'team/older'), false);
});

test('Enterprise login ignores an old server response after the server changes', async () => {
  let resolveOldLogin;
  const oldLogin = new Promise(resolve => { resolveOldLogin = resolve; });
  const logins = [], cancellations = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => {
      logins.push(request);
      return logins.length === 1 ? oldLogin : { status: 'connected', accountLabel: 'New account' };
    },
    'rocketbrain.cancelCloneAuthentication': () => {
      cancellations.push('cancel-requested'); return { status: 'cancel-requested' };
    },
    'rocketbrain.cloneListRepositories': request => ({ status: 'listed', repositories: [
      { name: 'team/new', url: `${request.server}/team/new.git` }
    ] })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://old.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'old-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush();
  field('Server').value = 'https://new.example.invalid'; field('Server').listeners.get('input')();
  assert.deepEqual(cancellations, ['cancel-requested']);
  assert.equal(field('Token').value, '', 'a token entered for the previous server is cleared');
  resolveOldLogin({ status: 'connected', accountLabel: 'Old account' });
  await flush();
  assert.equal(field('Search repositories'), undefined, 'the old server must not connect the new server UI');
  assert.equal(action('Log In').disabled, false);
  field('Token').value = 'new-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush();
  assert.deepEqual(logins.map(request => request.server), [
    'https://old.example.invalid', 'https://new.example.invalid'
  ]);
  assert.ok(action('team/new'));
  assert.equal(action('team/old'), undefined);
});

test('Enterprise repository refresh ignores a late list after leaving and returning to the account', async () => {
  let resolveOldList;
  const oldList = new Promise(resolve => { resolveOldList = resolve; });
  let listings = 0;
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Team' }
    ] }),
    'rocketbrain.cloneListRepositories': () => ++listings === 1 ? oldList :
      { status: 'listed', repositories: [
        { name: 'team/current', url: 'https://ghe.example.invalid/team/current.git' }
      ] }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const tab = label => descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === label));
  tab('GitHub Enterprise').click(); await flush();
  assert.equal(listings, 1);
  tab('Repository URL').click();
  tab('GitHub Enterprise').click(); await flush(); await flush();
  assert.equal(listings, 2);
  assert.ok(action('team/current'));
  resolveOldList({ status: 'listed', repositories: [
    { name: 'team/stale', url: 'https://ghe.example.invalid/team/stale.git' }
  ] });
  await flush();
  assert.ok(action('team/current'));
  assert.equal(action('team/stale'), undefined);
});

test('closing Clone during Enterprise account sign-in requests backend cancellation', async () => {
  let releaseAuthentication;
  const pendingAuthentication = new Promise(resolve => { releaseAuthentication = resolve; });
  const cancellations = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => pendingAuthentication,
    'rocketbrain.cancelCloneAuthentication': () => {
      cancellations.push('cancel-requested'); return { status: 'cancel-requested' };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click();
  await flush();
  action('Cancel').click();
  await flush();
  assert.deepEqual(cancellations, ['cancel-requested']);
  assert.equal(descendants(workbench.root).includes(dialog), false);
  releaseAuthentication({ status: 'connected', accountLabel: 'late-account' });
  await flush();
  assert.equal(descendants(workbench.root).includes(dialog), false,
    'A late account response must not reopen a closed Clone dialog');
});

test('Clone dialog shows destination and commit controls before accepting a repository URL', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneDefaultParent': () => 'C:\\Projects',
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush(); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  assert.ok(dialog, 'Clone command opens a central dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(field('URL'), 'Repository URL field is present');
  assert.ok(field('Clone into'), 'Destination field is present before input');
  assert.ok(field('Commits to clone'), 'Shallow history field is present before input');
  assert.ok(action('Clone'), 'Clone action is present before input');
  assert.ok(action('Cancel'), 'Cancel action is present before input');
  assert.equal(action('Clone').disabled, true);
  field('URL').value = 'file:///C:/remote.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\local-copy'; field('Clone into').listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Cancel').click();
  assert.equal(descendants(workbench.root).some(element => element.className === 'rb-clone-dialog'), false);
});

test('Clone destination buttons render in a TrustedHTML-restricted workbench', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialogOf = workbench => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const find = (dialog, label) => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const assertDestination = dialog => {
    assert.ok(find(dialog, 'Clone into'), 'The destination is rendered without a raw HTML sink');
    const browse = find(dialog, 'Choose parent folder');
    assert.ok(browse);
    assert.equal(browse.children[0].className, 'codicon codicon-folder');
    assert.equal(browse.children[0].attributes.get('aria-hidden'), 'true');
    assert.ok(descendants(dialog).some(element => element.tag === 'button' && element.textContent === 'Cancel'));
  };
  const unconnected = createWorkbench('intellij', false, 0, [], { rejectRawHtml: true,
    externalCommands: { 'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }) } });
  await unconnected.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  assertDestination(dialogOf(unconnected));
  const enterprise = descendants(dialogOf(unconnected)).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  assert.ok(find(dialogOf(unconnected), 'Token'));
  assert.equal(find(dialogOf(unconnected), 'Enterprise repository URL'), undefined);
  assert.equal(descendants(dialogOf(unconnected)).some(element => element.tag === 'button' &&
    element.textContent === 'Use Repository URL…'), false);
  assert.ok(descendants(dialogOf(unconnected)).some(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'Repository URL')));

  const connected = createWorkbench('intellij', false, 0, [], { rejectRawHtml: true,
    externalCommands: {
      'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
        provider: 'githubEnterprise', server: 'https://git.example.invalid', accountLabel: 'Fixture Account'
      }] }),
      'rocketbrain.cloneListRepositories': () => ({ status: 'listed', repositories: [] }),
    } });
  await connected.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const connectedEnterprise = descendants(dialogOf(connected)).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  connectedEnterprise.click();
  await flush(); await flush();
  assertDestination(dialogOf(connected));
  assert.ok(find(dialogOf(connected), 'Search repositories'));
});

test('Enterprise Clone shows safe account, list, search, and Git failure stages in its dialog', async () => {
  const secret = 'secret-token https://private.example.invalid/secret';
  let logins = 0, lists = 0, clones = 0;
  const repository = { name: 'team/sample', url: 'https://git.example.invalid/team/sample.git' };
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => ++logins === 1 ?
      { status: 'failed', code: 'authentication-failed', message: secret,
        diagnostic: { phase: 'account-identity', category: 'authentication', httpStatus: 401 } } :
      { status: 'connected', accountLabel: 'Team' },
    'rocketbrain.cloneListRepositories': request => request.query ?
      { status: 'failed', code: 'repository-not-found-or-inaccessible', message: secret,
        diagnostic: { phase: 'repository-search', category: 'repository-access', httpStatus: 404 } } :
      ++lists === 1 ? { status: 'failed', code: 'account-access-denied', message: secret,
        diagnostic: { phase: 'repository-list', category: 'authorization-or-rate-limit', httpStatus: 403 } } :
        { status: 'listed', repositories: [repository] },
    'rocketbrain.cloneRepository': () => {
      if (++clones > 1) throw Error(secret);
      return { status: 'failed', code: 'authentication-failed', message: secret,
        diagnostic: { phase: 'git-clone', category: 'authentication', exitCode: 128 } };
    },
    'rocketbrain.cloneStatus': () => ({ status: 'running', phase: secret })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const status = () => descendants(dialog).find(element => element.className === 'rb-clone-status');
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush();
  assert.match(status().textContent, /^Account sign-in: Authentication failed/);
  assert.doesNotMatch(status().textContent, /secret-token|private\.example/);
  action('Log In').click(); await flush(); await flush(); await flush();
  assert.match(status().textContent, /^Repository list: Access was denied or an API limit was reached/);
  action('Retry').click(); await flush(); await flush();
  field('Search repositories').value = 'missing'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380)); await flush();
  assert.ok(descendants(dialog).some(element => element.className.includes('rb-clone-repository-search-info') &&
    /^Repository search: The repository was not found/.test(element.textContent)));
  field('Search repositories').value = ''; field('Search repositories').listeners.get('input')();
  action('team/sample').click();
  field('Clone into').value = 'C:\\Projects\\sample'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.match(status().textContent, /^Git clone: Authentication failed/);
  assert.doesNotMatch(descendants(dialog).map(element => String(element.textContent || '')).join(' '),
    /secret-token|private\.example/);
  action('Clone').click(); await flush(); await flush();
  assert.equal(status().textContent, 'The repository could not be cloned.');
  assert.doesNotMatch(status().textContent, /secret-token|private\.example/);
});

test('Enterprise Clone replaces only the selected account token and retains the repository and destination', async () => {
  const server = 'https://ghe.example.invalid', selectedId = 'a'.repeat(64);
  const repository = { name: 'team/project', url: `${server}/team/project.git` };
  const logins = [], clones = [];
  let attempted = false;
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'Team', accountId: selectedId }
    ] }),
    'rocketbrain.cloneListRepositories': () => ({ status: 'listed', repositories: [repository] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request);
      return logins.length === 1 ? { status: 'failed', code: 'account-identity-mismatch' } :
        { status: 'connected', accountLabel: 'Team', accountId: selectedId }; },
    'rocketbrain.cloneRepository': request => { clones.push(request);
      if (!attempted) { attempted = true; return { status: 'failed', code: 'authentication-failed',
        diagnostic: { phase: 'git-clone', category: 'authentication' } }; }
      return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  action('team/project').click();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.ok(action('Replace token…'));
  action('Replace token…').click();
  assert.equal(field('Server').value, server);
  field('Token').value = 'wrong-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush();
  assert.equal(logins[0].accountId, selectedId);
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(status.textContent, /This token belongs to another account/);
  assert.equal(field('Token').value, '');
  field('Token').value = 'replacement-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush(); await flush();
  assert.equal(logins[1].accountId, selectedId);
  assert.equal(logins[1].server, server);
  assert.equal(field('Clone into').value, 'C:\\Projects\\project');
  assert.equal(action('team/project').classList.contains('rb-clone-repository-selected'), true);
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.length, 2);
  assert.equal(clones[1].url, repository.url);
  assert.equal(clones[1].destination, 'C:\\Projects\\project');
  assert.equal(clones[1].accountId, selectedId);
  assert.doesNotMatch(JSON.stringify(clones), /replacement-fixture-token|wrong-fixture-token/);
});

test('Enterprise Clone explains an SSO restricted repository list without showing its server header', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => ({ status: 'connected', accountLabel: 'Team' }),
    'rocketbrain.cloneListRepositories': () => ({ status: 'failed', code: 'sso-authorization-required',
      message: 'private-token https://private.example.invalid/authorize',
      diagnostic: { phase: 'repository-list', category: 'sso-authorization', httpStatus: 403 } })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush(); await flush();
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(status.textContent, /^Repository list: Authorize the selected token or SSH key/);
  assert.doesNotMatch(status.textContent, /private-token|private\.example/);
  assert.ok(action('Use Repository URL…'), 'a Git credential path remains available');
});

test('Clone shows Java import stage without rendering a raw importer error', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample' }),
      'rocketbrain.openClonedProject': () => ({ status: 'failed', code: 'import-failed',
        message: 'secret-token https://private.example.invalid/repository',
        diagnostic: { phase: 'java-project-import', category: 'import-error' } }),
    },
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: true }; },
    },
  });
  const { action, dialog, descendants } = await completeSyntheticClone(workbench);
  action('Trust Project').click(); await flush(); await flush();
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(status.textContent, /^Import Java project: The Java project import did not complete/);
  assert.doesNotMatch(status.textContent, /secret-token|private\.example/);
  assert.ok(action('Trust Project'), 'the user can retry after reviewing the import result');
  assert.notEqual(workbench.root.children.find(child => child.className === 'rb-clone-backdrop')?.style.display,
    'none', 'the Clone dialog returns for a failed import');
});

test('Clone releases its modal while Java first-import settings are reviewed', async () => {
  let workbench;
  const choices = [];
  workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample' }),
      'rocketbrain.openClonedProject': async () => {
        const choice = await workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog',
          { path: 'C:\\Projects\\sample', model: 'gradle', distribution: 'wrapper' });
        choices.push(choice);
        return { status: 'review-required' };
      },
    },
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: true }; },
    },
  });
  const { action, dialog, descendants } = await completeSyntheticClone(workbench);
  const cloneBackdrop = workbench.root.children.find(child => child.className === 'rb-clone-backdrop');
  action('Trust Project').click();
  await flush(); await flush();
  const settings = descendants(workbench.root).find(element =>
    element.attributes.get('aria-label') === 'Gradle Settings');
  assert.ok(settings, 'Java import can open the build-settings dialog');
  assert.equal(cloneBackdrop.style.display, 'none');
  descendants(settings).find(element => element.tag === 'button' && element.textContent === 'Continue').click();
  await flush(); await flush();
  assert.equal(choices[0].status, 'continue');
  assert.equal(descendants(workbench.root).includes(dialog), false);
});

test('Clone accepts Java source-root recognition and reports whether it is a separate project', async () => {
  for (const [status, notice] of [
    ['observed-sources', 'Java sources recognized in the cloned project'],
    ['observed-in-parent', 'Java sources recognized in an existing parent project'],
  ]) {
    const workbench = createWorkbench('intellij', false, 0, [], {
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample' }),
        'rocketbrain.openClonedProject': () => ({ status, path: 'C:\\Projects\\sample',
          sourceRoot: 'C:\\private\\source', message: 'private-test-token' }),
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    const { action, dialog, descendants } = await completeSyntheticClone(workbench);
    action('Trust Project').click(); await flush(); await flush();
    assert.equal(descendants(workbench.root).includes(dialog), false,
      `${status} should complete the Clone follow-up`);
    const messages = workbench.events.filter(event => event[0] === 'info').map(event => event[1]);
    assert.ok(messages.some(message => message.includes(notice)));
    assert.equal(messages.some(message => /private-test-token|private\\source/.test(message)), false);
  }
});

test('View modes hide and restore workbench parts while Compact persists independently', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain'], [1, 'workbench.panel.output']], { profileStorage });
  await flush();
  const appearance = workbench.menus.filter(row => row.id === 'appearance').map(row => row.item.command?.id);
  for (const command of ['rocketbrain.desktop.toggleFullScreen',
    'rocketbrain.desktop.toggleDistractionFreeMode', 'rocketbrain.desktop.togglePresentationMode',
    'rocketbrain.desktop.toggleZenMode', 'rocketbrain.desktop.toggleCompactMode']) {
    assert.ok(appearance.includes(command));
  }
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleDistractionFreeMode');
  assert.equal(workbench.centered, true);
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), true);
  assert.equal(workbench.visible.has(0), false);
  assert.equal(workbench.visible.has(1), false);
  assert.ok(workbench.events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.statusbar'));
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleDistractionFreeMode');
  assert.equal(workbench.centered, false);
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), false);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(workbench.visible.get(1), 'workbench.panel.output');

  await workbench.commands.executeCommand('rocketbrain.desktop.togglePresentationMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), true);
  assert.equal(workbench.root.classList.contains('rb-presentation-mode'), true);
  assert.equal(workbench.events.filter(event => event[1] === 'editor.action.fontZoomIn').length, 3);
  await workbench.commands.executeCommand('rocketbrain.desktop.togglePresentationMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), false);
  assert.equal(workbench.events.filter(event => event[1] === 'editor.action.fontZoomOut').length, 3);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleCompactMode');
  assert.equal(workbench.root.classList.contains('rb-compact-mode'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.compactMode'), 'true');
  const restored = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(restored.root.classList.contains('rb-compact-mode'), true);
});

test('View Appearance and Quick Switch share live Enter/Exit labels for Full Screen and Zen', async () => {
  const settings = { pick: 'Exit Full Screen' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const modes = ['rocketbrain.desktop.toggleFullScreen', 'rocketbrain.desktop.toggleDistractionFreeMode',
    'rocketbrain.desktop.togglePresentationMode', 'rocketbrain.desktop.toggleZenMode', 'rocketbrain.desktop.toggleCompactMode'];
  const labels = () => modes.map(id => workbench.menuRegistry.getMenuItems('appearance')
    .find(item => item.command?.id === id)?.command.title);
  assert.deepEqual(labels(), ['Enter Full Screen', 'Enter Distraction Free Mode',
    'Enter Presentation Mode', 'Enter Zen Mode', 'Compact Mode'], 'IntelliJ IDEA 2026.3 names the row Compact Mode in both states');

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleFullScreen');
  assert.equal(workbench.root.classList.contains('fullscreen'), true);
  assert.equal(labels()[0], 'Exit Full Screen');
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), false);
  assert.equal(labels()[0], 'Enter Full Screen');

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleZenMode');
  assert.equal(labels()[3], 'Exit Zen Mode');
  settings.pick = 'Exit Zen Mode';
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(labels()[3], 'Enter Zen Mode');

  workbench.root.classList.add('fullscreen');
  workbench.updateContext('isFullscreen', true);
  assert.equal(labels()[0], 'Exit Full Screen', 'native full-screen actions refresh the menu through the context');
  workbench.root.classList.remove('fullscreen');
  workbench.updateContext('isFullscreen', false);
  assert.equal(labels()[0], 'Enter Full Screen');
});

test('Quick Switch uses active viewing mode labels and a mode switch restores presentation layout', async () => {
  const settings = { pick: 'Enter Distraction Free Mode' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), true);
  settings.pick = 'Exit Distraction Free Mode';
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), false);
  assert.ok(workbench.events.some(event => event[0] === 'pick' && event[1] === 'View Mode' &&
    event[2].includes('Exit Distraction Free Mode')));
  await workbench.commands.executeCommand('rocketbrain.desktop.togglePresentationMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), true);
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(workbench.root.classList.contains('fullscreen'), false);
  assert.equal(workbench.root.classList.contains('rb-presentation-mode'), false);
  assert.equal(workbench.root.dataset.rocketbrainMode, 'database');
});

test('empty Java window shows Home actions and recent projects, then yields to a workspace', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders', toString: () => 'file:///C:/Projects/Orders' };
  const remoteUri = { scheme: 'file', fsPath: 'C:\\Projects\\Remote.code-workspace', path: '/C:/Projects/Remote.code-workspace',
    toString: () => 'file:///C:/Projects/Remote.code-workspace' };
  const workbench = createWorkbench('intellij', false, 0, [], {
    pick: 'Spring Project', recentProjects: [{ folderUri, label: 'Orders' },
      { workspace: { configPath: remoteUri }, remoteAuthority: 'ssh-remote+host', label: 'Remote' }]
  });
  const { homeSidebar, homeEditor, events } = workbench;
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const action = label => descendants(homeSidebar).find(element => element.attributes.get('aria-label') === label);
  await flush();
  assert.equal(homeSidebar.hidden, false);
  assert.equal(homeEditor.hidden, false);
  assert.equal(workbench.databaseHomeEditor.hidden, true);
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 625,
    'Empty Java Home keeps the project/editor divider at the observed position');
  assert.equal(workbench.header.children[2].hidden, true, 'Run configuration is absent before a project opens');
  assert.equal(workbench.header.children[4].hidden, true, 'Run actions are absent before a project opens');
  assert.equal(workbench.button('Home').attributes.get('aria-label'), 'Home');
  assert.equal(workbench.header.children[1].children[0].hidden, true);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  for (const label of ['Open', 'New', 'Clone Repository', 'Connect to Remote', 'All Recent']) assert.ok(action(label));
  assert.deepEqual(homeSidebar.children[1].children.map(button => button.attributes.get('aria-label')),
    ['Open', 'New', 'Clone Repository', 'Connect to Remote']);
  assert.equal(homeEditor.querySelector('.rb-home-center').children.length, 1,
    'The center of Home only contains the quick actions');
  const quickActions = descendants(homeEditor).find(element => element.className === 'rb-home-quick-actions');
  assert.deepEqual(quickActions.children.map(button => button.attributes.get('aria-label')),
    ['New Markdown File', 'Open File', 'Open Terminal']);
  const homeSettings = homeEditor.querySelector('.rb-home-settings-footer');
  assert.ok(!homeSidebar.querySelector('.rb-home-settings-footer'),
    'Plugins and Theme belong below the central Home actions, not in the project pane');
  assert.equal(homeEditor.children.at(-1), homeSettings);
  assert.deepEqual(homeSettings.children.map(button => button.attributes.get('aria-label')),
    ['Plugins', 'Theme', 'Keymap']);
  homeSettings.children[2].click();
  await flush();
  const keymapDialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(keymapDialog, 'Home Keymap opens the existing Settings dialog');
  assert.ok(descendants(keymapDialog).some(element =>
    String(element.textContent).includes('Keymap: Windows')));
  descendants(keymapDialog).find(element => element.tag === 'button' && element.textContent === 'Cancel').click();
  await flush();
  assert.ok(!workbench.root.querySelector('.rb-settings-backdrop'));
  assert.deepEqual(homeSidebar.children.map(element => element.className),
    ['rb-home-project-header', 'rb-home-project-actions', 'rb-home-search-row', 'rb-home-recent-list']);
  assert.equal(descendants(homeSidebar).find(element => element.className === 'rb-home-search').placeholder,
    'Search projects');
  assert.equal(homeSidebar.querySelector('.rb-home-search-row').children[0].className, 'codicon codicon-search');
  assert.ok(descendants(homeSidebar).some(element => element.textContent === 'Orders'));

  action('All Recent').click();
  await flush();
  assert.ok(events.some(event => event[0] === 'command' && event[1] === 'workbench.action.openRecent'));

  for (const [label, command] of [
    ['Open', 'rocketbrain.java.openProject'], ['New', 'rocketbrain.spring.createProject']
  ]) {
    action(label).click();
    await flush();
    assert.ok(events.some(event => event[0] === 'command' && event[1] === command));
  }
  action('Clone Repository').click();
  await flush();
  const cloneDialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  assert.ok(cloneDialog, 'Home Clone opens the central repository dialog');
  assert.equal(events.some(event => event[0] === 'command' && event[1] === 'git.clone'), false);
  descendants(cloneDialog).find(element => element.attributes.get('aria-label') === 'Close').click();
  const recentButtons = descendants(homeSidebar).filter(element => element.className === 'rb-home-recent');
  recentButtons[0].click();
  await flush();
  assert.ok(events.some(event => event[1] === 'rocketbrain.java.openProject' && event[2]?.uri === folderUri));
  recentButtons[1].click();
  await flush();
  const remoteOpen = events.find(event => event[0] === 'open-window');
  assert.equal(remoteOpen?.[1]?.[0]?.workspaceUri, remoteUri);
  assert.deepEqual(JSON.parse(JSON.stringify(remoteOpen?.[2])), { remoteAuthority: 'ssh-remote+host' });
  const search = descendants(homeSidebar).find(element => element.className === 'rb-home-search');
  search.value = 'absent';
  search.listeners.get('input')();
  assert.ok(descendants(homeSidebar).some(element => element.textContent === 'No matching projects'));
  workbench.updateContext('workspaceFolderCount', 1);
  assert.equal(homeSidebar.hidden, true);
  assert.equal(homeEditor.hidden, true);
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 440);
});

test('Java Home divider stays in the observed position across window sizes and respects View resizing', async () => {
  for (const workbenchWidth of [1456, 1936]) {
    const home = createWorkbench('intellij', false, 0, [], { workbenchWidth });
    await flush();
    assert.equal(home.homeSidebar.hidden, false);
    const homeRight = home.root.querySelector('.rb-home-right-tools');
    assert.equal(home.root.classList.contains('rb-home-default-layout'), true);
    assert.equal(homeRight.hidden, false, 'default Home keeps the notification rail on the right');
    assert.deepEqual(homeRight.children.map(button => button.attributes.get('aria-label')), ['Notifications']);
    assert.equal(home.javaRightTools.hidden, true, 'project-only tools stay off the Home rail');
    assert.deepEqual(home.javaTools.children.map(button => button.attributes.get('aria-label')).slice(0, 4),
      ['Project', 'Structure', 'Bookmarks', 'Commit']);
    assert.ok(home.javaBottomTools.children.some(button => button.attributes.get('aria-label') === 'Terminal'));
    assert.equal(home.partSizes.get('workbench.parts.sidebar').width, 625,
      `Home pane width at ${workbenchWidth}px`);
    homeRight.children[0].click();
    await flush();
    assert.ok(home.events.some(event => event[0] === 'command' && event[1] === 'notifications.showList'));
    await home.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
    assert.equal(homeRight.hidden, true, 'View hides both Home rails');
    await home.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
    assert.equal(homeRight.hidden, false, 'View restores the Home right rail');
    home.updateContext('workspaceFolderCount', 1);
    assert.equal(home.partSizes.get('workbench.parts.sidebar').width, 440,
      'opening a project restores its project tool window width');
    assert.equal(homeRight.hidden, true, 'the Home-only rail leaves the project screen');
    assert.equal(home.javaRightTools.hidden, false, 'project tools return to the project right rail');
  }

  const narrowHome = createWorkbench('intellij', false, 0, [], { workbenchWidth: 960 });
  await flush();
  assert.equal(narrowHome.partSizes.get('workbench.parts.sidebar').width, 540,
    'a narrow Home leaves room for the editor');

  const customized = createWorkbench('intellij', false, 1, [], { workbenchWidth: 1456 });
  await flush();
  customized.partSizes.set('workbench.parts.sidebar', { width: 510, height: 800 });
  customized.button('Database Mode').click();
  await flush();
  customized.button('Java Mode').click();
  await flush();
  assert.equal(customized.partSizes.get('workbench.parts.sidebar').width, 510);
  customized.updateContext('workspaceFolderCount', 0);
  assert.equal(customized.homeSidebar.hidden, false);
  assert.equal(customized.root.classList.contains('rb-home-default-layout'), false,
    'a saved View layout keeps its own tool-window placement');
  assert.equal(customized.root.querySelector('.rb-home-right-tools').hidden, true);
  assert.equal(customized.partSizes.get('workbench.parts.sidebar').width, 510,
    'Home honors a width saved through View customization');
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /rb-home-default-layout \.rb-home-editor\s*\{\s*padding-inline-end: 66px;/);
  assert.match(css, /\.rb-home-right-tools\s*\{\s*z-index: 35;/,
    'the notification rail must paint above the Home editor overlay');
  assert.match(css, /rb-home-default-layout \.rb-workbench-tool-rail > \.rb-workbench-tool-group[\s\S]*?not\(\[aria-label='Project'\]\):not\(\[aria-label='Terminal'\]\)/);
});

test('Home and File open the observed remote dialog, and configured SSH and WSL actions reach their backends', async () => {
  const calls = [];
  const probes = [];
  const profile = {id: 'reviewed', user: 'dev', host: 'example.invalid', root: '/srv/project'};
  const workbench = createWorkbench('intellij', false, 0, [], {
    configurationService: {keys: () => ({default: []}), inspect: () => ({}),
      getValue: key => key === 'rocketbrain.sshWorkspace.profiles' ? [profile] : undefined,
      async updateValue() {}},
    externalCommands: {
      'rocketbrain.sshWorkspace.attach': selection => {calls.push(['ssh', selection]); return {scheme: 'rocketbrain-ssh'};},
      'rocketbrain.sshWorkspace.probeHost': request => {probes.push(request); return {kind: 'refused', port: 22};},
      'rocketbrain.wsl.openProject': () => calls.push(['wsl']),
      'rocketbrain.java.openProject': () => calls.push(['local-project']),
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeAction = descendants(workbench.homeSidebar).find(element =>
    element.attributes.get('aria-label') === 'Connect to Remote');
  const dialog = () => workbench.root.querySelector('.rb-remote-backdrop')?.children[0];
  const inside = text => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === text);
  const part = className => descendants(dialog()).find(element => element.className === className);
  assert.ok(workbench.menus.some(row => row.id === 'file' &&
    row.item.command?.id === 'rocketbrain.desktop.connectToRemote'));
  await flush();
  homeAction.click();
  await flush();
  assert.ok(dialog(), JSON.stringify(workbench.root.children.map(child => child.className)));
  assert.equal(dialog().attributes.get('aria-label'), 'Connect to Remote');
  assert.equal(dialog().classList.contains('rb-remote-home'), true);
  assert.deepEqual(dialog().querySelector('.rb-remote-tabs').children.map(button => button.textContent),
    ['SSH', 'WSL', 'Dev Container', 'Link']);
  assert.equal(part('rb-remote-support'), undefined, 'the first screen has no implementation note below its actions');
  const host = part('rb-remote-input');
  const configuredHosts = descendants(dialog()).find(element =>
    element.attributes.get('aria-label') === 'Configured SSH hosts');
  assert.deepEqual(part('rb-remote-address-row').children, [host, configuredHosts],
    'SSH input and recent-host arrow share one combo control');
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  assert.equal(configuredHosts.attributes.get('aria-controls'), part('rb-remote-host-list').attributes.get('id'));
  host.listeners.get('keydown')({key: 'ArrowDown', preventDefault() {}});
  assert.equal(part('rb-remote-host-list').hidden, false);
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'true');
  workbench.documentListeners.get('keydown')({key: 'Escape', preventDefault() {}, stopPropagation() {}});
  assert.ok(dialog(), 'the first Escape closes only the saved-host dropdown');
  assert.equal(part('rb-remote-host-list').hidden, true);
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  host.listeners.get('keydown')({key: 'ArrowDown', preventDefault() {}});
  host.listeners.get('keydown')({key: 'Escape', preventDefault() {}});
  assert.equal(part('rb-remote-host-list').hidden, true);
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  host.value = 'unknown@host'; host.listeners.get('input')(); inside('Connect').click(); await flush();
  assert.equal(probes.length, 1);
  assert.equal(probes[0].address, 'unknown@host');
  assert.equal(host.value, 'unknown@host', 'the entered host remains after a failed attempt');
  const feedback = descendants(dialog()).find(element => element.className === 'rb-remote-feedback');
  assert.equal(feedback.classList.contains('rb-remote-feedback-error'), true);
  assert.ok(descendants(feedback).some(element => /Connection refused/.test(element.textContent)));
  assert.equal(calls.length, 0, 'unknown hosts must not be sent to the configured-profile backend');
  inside('Troubleshooting').click();
  assert.equal(part('rb-remote-feedback-details').hidden, false);
  configuredHosts.click();
  assert.equal(part('rb-remote-host-list').hidden, false);
  inside('dev@example.invalid · reviewed').click();
  assert.equal(host.value, 'dev@example.invalid');
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  assert.equal(part('rb-remote-feedback'), undefined);
  inside('Connect').click(); await flush();
  assert.equal(calls[0][0], 'ssh');
  assert.equal(calls[0][1].profileId, 'reviewed');
  assert.equal(dialog(), undefined, 'successful SSH connection closes the entry dialog');
  assert.ok(workbench.events.some(event => event[1] === 'workbench.view.extension.rocketbrain-infrastructure'));

  await workbench.commands.executeCommand('rocketbrain.desktop.connectToRemote');
  inside('WSL').click();
  assert.equal(part('rb-remote-support'), undefined);
  assert.equal(inside('New Project').disabled, true);
  inside('Open…').click(); await flush();
  assert.deepEqual(calls[1], ['wsl']);

  await workbench.commands.executeCommand('rocketbrain.desktop.connectToRemote');
  inside('Dev Container').click();
  assert.equal(part('rb-remote-support'), undefined);
  assert.equal(inside('New Dev Container').disabled, true);
  inside('Open…').click(); await flush();
  assert.deepEqual(calls[2], ['local-project']);

  await workbench.commands.executeCommand('rocketbrain.desktop.connectToRemote');
  inside('Link').click();
  assert.equal(part('rb-remote-support'), undefined);
  assert.equal(inside('Connect').disabled, true);
  inside('Close').click();
  assert.equal(dialog(), undefined);
});

test('Home repairs a moved local recent project only after the replacement opens', async () => {
  const oldUri = { scheme: 'file', fsPath: 'C:\\old\\orders', path: '/c:/old/orders',
    toString: () => 'file:///c:/old/orders' };
  const oldEntry = { folderUri: oldUri, label: 'Orders' };
  let entries = [oldEntry];
  const history = [], opened = [];
  const workspacesService = {
    onDidChangeRecentlyOpened: () => ({ dispose() {} }),
    getRecentlyOpened: async () => ({ workspaces: entries, files: [] }),
    async addRecentlyOpened(recent) { history.push(['add', recent[0].folderUri.fsPath]); entries = [...recent, ...entries]; },
    async removeRecentlyOpened(uris) { history.push(['remove', uris[0].fsPath]);
      entries = entries.filter(item => item.folderUri !== uris[0]); },
  };
  let replacement = { status: 'cancelled', step: 'selection' };
  const workbench = createWorkbench('intellij', false, 0, [], { workspacesService,
    externalCommands: { 'rocketbrain.java.openProject': argument => {
      opened.push(argument);
      return argument.origin === 'recent' ? { status: 'missing', root: oldUri.fsPath } : replacement;
    } } });
  for (let i = 0; i < 3; i++) await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const clickRecent = () => descendants(workbench.homeSidebar)
    .find(element => element.className === 'rb-home-recent').click();
  clickRecent();
  for (let i = 0; i < 4; i++) await flush();
  assert.deepEqual(history, [], 'cancelling the locator leaves recent history unchanged');
  assert.equal(entries[0], oldEntry);
  assert.equal(opened[1].repairMissingRecent, true);
  replacement = { status: 'review-required', root: 'C:\\new\\orders' };
  clickRecent();
  for (let i = 0; i < 4; i++) await flush();
  assert.deepEqual(history, [], 'a project awaiting import review does not replace the old recent row');
  replacement = { status: 'opened', root: 'C:\\new\\orders' };
  clickRecent();
  for (let i = 0; i < 4; i++) await flush();
  assert.deepEqual(history, [['add', 'C:\\new\\orders'], ['remove', oldUri.fsPath]]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].folderUri.fsPath, 'C:\\new\\orders');
  assert.equal(entries[0].label, 'Orders');
  assert.equal(descendants(workbench.homeSidebar)
    .find(element => element.className === 'rb-home-recent-path').textContent, 'C:\\new\\orders');
});

function projectIconBrowser(png, drawn) {
  const svgNamespace = 'http://www.w3.org/2000/svg';
  return {
    DOMParser: class {
      parseFromString(svg) {
        const names = [...(svg.match(/<svg\s+([^>]+)>/)?.[1] ?? '').matchAll(/([\w:-]+)="([^"]*)"/g)]
          .map(match => ({ name: match[1], value: match[2], prefix: match[1].includes(':') ? 'xlink' : null }));
        const children = svg.includes('<script') ? [{ localName: 'script', namespaceURI: svgNamespace,
          attributes: [], children: [] }] : [{ localName: 'path', namespaceURI: svgNamespace,
          attributes: [{ name: 'd', value: 'M0 0 L64 64', prefix: null }], children: [] }];
        const root = { localName: 'svg', namespaceURI: svgNamespace, attributes: names, children, outerHTML: svg,
          getAttribute(name) { return names.find(attribute => attribute.name === name)?.value ?? null; } };
        return { documentElement: root, getElementsByTagName: () => [] };
      }
    },
    Image: class {
      naturalWidth = 64; naturalHeight = 64;
      set src(value) { this.source = value; queueMicrotask(() => this.onload?.()); }
    },
    canvas: { getContext: () => ({ drawImage: () => drawn.push('draw') }), toDataURL: () => png },
  };
}

test('IntelliJ Home project icon stages SVG selection and deletion, then restores a PNG icon on restart', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders',
    toString: () => 'file:///C:/Projects/Orders' };
  const iconUri = { scheme: 'file', fsPath: 'C:\\Icons\\orders.svg', path: '/C:/Icons/orders.svg' };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path d="M0 0 L64 64"/></svg>';
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const profileStorage = new Map(), drawn = [], reads = [];
  const options = { profileStorage, recentProjects: [{ folderUri, label: 'Orders' }],
    ...projectIconBrowser(png, drawn),
    fileDialogService: { async showOpenDialog(settings) {
      assert.equal(settings.filters[0].extensions[0], 'svg');
      assert.equal(settings.availableFileSystems[0], 'file');
      return [iconUri];
    } },
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile(uri, options) {
      reads.push([uri, options.limits.size]);
      return { value: { byteLength: Buffer.byteLength(svg), toString: () => svg } };
    } },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const workbench = createWorkbench('intellij', false, 0, [], options);
  await flush();
  const recent = () => descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-recent');
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-icon-dialog');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const menuItem = label => descendants(descendants(workbench.root)
    .find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.tag === 'button' && element.textContent === label);
  const open = () => { recent().listeners.get('contextmenu')({ clientX: 20, clientY: 20,
    preventDefault() {}, stopPropagation() {} }); menuItem('Set Custom Project Icon').click(); };
  open(); await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Set Custom Project Icon');
  button('Choose SVG…').click(); await flush(); await flush();
  assert.equal(descendants(dialog()).find(element => element.className === 'rb-home-icon-image')?.src, png,
    descendants(dialog()).find(element => element.className === 'rb-home-icon-error')?.textContent);
  assert.equal(profileStorage.has('rocketbrain.workbench.homeRecentIcons.v1'), false);
  button('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.homeRecentIcons.v1'), false);
  open(); await flush(); button('Choose SVG…').click(); await flush(); await flush();
  button('OK').click();
  assert.deepEqual(reads.map(([, limit]) => limit), [256 * 1024, 256 * 1024]);
  assert.equal(drawn.length, 2);
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentIcons.v1')),
    [['|file:///C:/Projects/Orders', png]]);
  assert.equal(recent().children[0].tag, 'img');
  assert.equal(recent().children[0].src, png);
  const restored = createWorkbench('intellij', false, 0, [], options);
  await flush();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-recent').children[0].src, png);
  open(); await flush(); button('Delete').click(); button('Cancel').click();
  assert.equal(recent().children[0].src, png);
  open(); await flush(); button('Delete').click(); button('OK').click();
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentIcons.v1')), []);
  assert.equal(recent().children[0].tag, 'span');
});

test('IntelliJ Home rejects active or oversized SVG project icons without saving them', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders',
    toString: () => 'file:///C:/Projects/Orders' };
  const iconUri = { scheme: 'file', path: '/C:/Icons/orders.svg' };
  const profileStorage = new Map(), drawn = [];
  let svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script/></svg>';
  let bytes = Buffer.byteLength(svg);
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage,
    recentProjects: [{ folderUri, label: 'Orders' }], ...projectIconBrowser(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB', drawn),
    fileDialogService: { async showOpenDialog() { return [iconUri]; } },
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile() {
      return { value: { byteLength: bytes, toString: () => svg } };
    } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const recent = () => descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-recent');
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-icon-dialog');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const open = () => { recent().listeners.get('contextmenu')({ clientX: 20, clientY: 20,
    preventDefault() {}, stopPropagation() {} });
    descendants(descendants(workbench.root).find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
      .find(element => element.textContent === 'Set Custom Project Icon').click(); };
  await flush(); open(); await flush();
  button('Choose SVG…').click(); await flush(); await flush();
  assert.equal(descendants(dialog()).find(element => element.className === 'rb-home-icon-error').textContent,
    'Choose a static SVG icon smaller than 256 KB.');
  assert.equal(drawn.length, 0);
  button('Cancel').click();
  svg = '<svg xmlns="http://www.w3.org/2000/svg"/>'; bytes = 256 * 1024 + 1;
  open(); await flush(); button('Choose SVG…').click(); await flush(); await flush();
  assert.equal(descendants(dialog()).find(element => element.className === 'rb-home-icon-error').textContent,
    'Choose a static SVG icon smaller than 256 KB.');
  button('OK').click();
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentIcons.v1')), []);
  assert.equal(drawn.length, 0);
});

test('IntelliJ Home groups recent projects from their context menu and opens every group member in a new window', async () => {
  const uri = name => ({ scheme: 'file', fsPath: `C:\\Projects\\${name}`, path: `/C:/Projects/${name}`,
    toString: () => `file:///C:/Projects/${name}` });
  const first = uri('Orders'), second = uri('Billing'), third = uri('Inventory');
  const profileStorage = new Map();
  const opened = [];
  const options = { profileStorage, recentProjects: [
    { folderUri: first, label: 'Orders' }, { folderUri: second, label: 'Billing' },
    { folderUri: third, label: 'Inventory' }],
    externalCommands: { 'rocketbrain.java.openProject': argument => { opened.push(argument); return { status: 'opened' }; } } };
  const workbench = createWorkbench('intellij', false, 0, [], options);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const project = label => descendants(workbench.homeSidebar)
    .find(element => element.className === 'rb-home-recent-name' && element.textContent === label)?.parentElement;
  const menuButton = label => descendants(descendants(workbench.root)
    .find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.tag === 'button' && element.textContent === label);
  const context = label => project(label).listeners.get('contextmenu')({ clientX: 300, clientY: 240,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  context('Orders');
  menuButton('New Project Group').click(); await flush();
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-group-dialog');
  assert.equal(dialog.attributes.get('aria-label'), 'Create New Project Group');
  const name = dialog.querySelector('.rb-home-group-name');
  name.value = 'Services';
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  assert.equal(descendants(workbench.root).some(element => element.className === 'rb-clone-dialog rb-home-group-dialog'), false);
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group').attributes.get('aria-label'), 'Services');
  context('Orders');
  assert.equal(menuButton('Move to Group'), undefined, 'a group member has no empty destination submenu');
  context('Billing');
  menuButton('Move to Group').click(); await flush();
  menuButton('Services').click(); await flush();
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentGroups.v1'));
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].projectKeys, ['|file:///C:/Projects/Orders', '|file:///C:/Projects/Billing']);
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 2);
  descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-more')
    .listeners.get('click')({ clientX: 350, clientY: 220 });
  menuButton('All Projects in Group').click();
  await flush(); await flush();
  assert.deepEqual(opened.map(value => [value.uri.fsPath, value.openInNewWindow]), [
    [first.fsPath, true], [second.fsPath, true] ]);
  const restored = createWorkbench('intellij', false, 0, [], options);
  await flush();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 2);
  const search = descendants(restored.homeSidebar).find(element => element.className === 'rb-home-search');
  search.value = 'Services'; search.listeners.get('input')();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 2,
    'Searching a group name shows all its recent members');
  search.value = 'Billing'; search.listeners.get('input')();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 1);
});

test('IntelliJ Home group cancellation and ungroup leave recent project history intact', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders',
    toString: () => 'file:///C:/Projects/Orders' };
  const profileStorage = new Map();
  let entries = [{ folderUri, label: 'Orders' }];
  const workbench = createWorkbench('intellij', false, 0, [], {
    profileStorage, workspacesService: {
      onDidChangeRecentlyOpened: () => ({ dispose() {} }),
      getRecentlyOpened: async () => ({ workspaces: entries, files: [] }),
      removeRecentlyOpened: async uris => { entries = entries.filter(entry => !uris.includes(entry.folderUri)); },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await flush();
  const recent = () => descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-recent');
  const context = () => recent().listeners.get('contextmenu')({ clientX: 50, clientY: 75,
    preventDefault() {}, stopPropagation() {} });
  const item = label => descendants(descendants(workbench.root)
    .find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.tag === 'button' && element.textContent === label);
  context(); item('New Project Group').click(); await flush();
  let dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-group-dialog');
  assert.equal(workbench.root.ownerDocument.activeElement, dialog.querySelector('.rb-home-group-name'));
  dialog.querySelector('.rb-home-group-name').value = 'Team';
  descendants(dialog).find(element => element.textContent === 'Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.homeRecentGroups.v1'), false);
  assert.equal(workbench.root.ownerDocument.activeElement,
    descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-search'));
  context(); item('New Project Group').click(); await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-group-dialog');
  dialog.querySelector('.rb-home-group-name').value = 'Team';
  descendants(dialog).find(element => element.textContent === 'OK').click();
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group').attributes.get('aria-label'), 'Team');
  descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-more')
    .listeners.get('click')({ clientX: 350, clientY: 220 });
  item('Ungroup Projects').click(); await flush();
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group'), undefined);
  assert.equal(recent().querySelector('.rb-home-recent-name').textContent, 'Orders');
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentGroups.v1')), []);
  context();
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {} });
  assert.equal(workbench.root.ownerDocument.activeElement, recent());
  context(); item('Remove from Recent Projects').click(); await flush(); await flush();
  assert.deepEqual(entries, []);
  assert.equal(recent(), undefined);
  const another = createWorkbench('intellij', false, 0, [], {
    recentProjects: [{ folderUri, label: 'Orders' }] });
  await flush();
  descendants(another.homeSidebar).find(element => element.className === 'rb-home-recent')
    .listeners.get('contextmenu')({ clientX: 50, clientY: 75, preventDefault() {}, stopPropagation() {} });
  descendants(descendants(another.root).find(element =>
    element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.textContent === 'New Project Group').click();
  await flush();
  assert.ok(descendants(another.root).some(element => element.className === 'rb-clone-dialog rb-home-group-dialog'));
  another.dispose();
  assert.equal(descendants(another.root).some(element => element.className === 'rb-clone-dialog rb-home-group-dialog'), false);
});

test('IntelliJ Home retains grouped recent projects past the first 50 and restores over 100 members', async () => {
  const recentProjects = Array.from({ length: 101 }, (_, index) => {
    const name = `Project${index + 1}`;
    const folderUri = { scheme: 'file', fsPath: `C:\\Projects\\${name}`, path: `/C:/Projects/${name}`,
      toString: () => `file:///C:/Projects/${name}` };
    return { folderUri, label: name };
  });
  const profileStorage = new Map([['rocketbrain.workbench.homeRecentGroups.v1', JSON.stringify([{
    name: 'Services', expanded: true,
    projectKeys: recentProjects.map(entry => `|${entry.folderUri.toString()}`),
  }])]]);
  const opened = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, recentProjects,
    externalCommands: { 'rocketbrain.java.openProject': argument => { opened.push(argument); return { status: 'opened' }; } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await flush();
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 101);
  descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-more')
    .listeners.get('click')({ clientX: 350, clientY: 220 });
  descendants(descendants(workbench.root).find(element =>
    element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.textContent === 'All Projects in Group').click();
  for (let index = 0; index < 3; index++) await flush();
  assert.equal(opened.length, 101);
  assert.equal(opened.at(-1).uri.fsPath, recentProjects.at(-1).folderUri.fsPath);
  assert.ok(opened.every(argument => argument.openInNewWindow === true));
});

test('empty Java Home quick actions open Markdown, file, terminal, Plugins, and Theme routes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const [label, eventType, command] of [
    ['New Markdown File', 'open-editor', null],
    ['Open File', 'command', 'workbench.action.files.openFile'],
    ['Open Terminal', 'command', 'workbench.action.terminal.new'],
    ['Plugins', 'command', 'rocketbrain.desktop.settingsDialog'],
    ['Theme', 'command', 'workbench.action.selectTheme'],
  ]) {
    const workbench = createWorkbench('intellij', false, 0);
    const action = descendants(workbench.homeEditor).concat(descendants(workbench.homeSidebar))
      .find(element => element.attributes.get('aria-label') === label);
    assert.ok(action, `${label} appears on Home`);
    action.click();
    await flush();
    const event = workbench.events.find(item => item[0] === eventType &&
      (command === null || item[1] === command));
    assert.ok(event, `${label} opens its route`);
    if (label === 'New Markdown File') {
      assert.equal(event[1]?.languageId, 'markdown');
      assert.equal(event[1]?.options?.pinned, true);
    }
    if (label === 'Plugins') assert.equal(event[2]?.page, 'plugins');
  }
});

test('New Project of Home and File, and Module… of File ▸ New, ask the extension what their windows show', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { picks: ['Project'], externalCommands: { 'rocketbrain.java.newProject.start': () => undefined, 'rocketbrain.java.newModule.start': () => undefined } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  descendants(workbench.homeSidebar).find(element => element.attributes.get('aria-label') === 'New').click();
  await flush(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.newProject.start'), 'Home New > Project opens the window');
  const row = id => workbench.menus.find(item => (item.id?.id ?? item.id) === 'RocketbrainFileNewMenu' && item.item.command?.id === id)?.item;
  assert.ok(workbench.menus.some(item => item.id === 'file' && item.item.command?.id === 'rocketbrain.desktop.newProjectDialog'));
  assert.equal(row('rocketbrain.desktop.newProjectDialog')?.group, 'project');
  assert.deepEqual([row('rocketbrain.desktop.newModuleDialog')?.command.title, row('rocketbrain.desktop.newModuleDialog')?.order], ['Module…', 3]);
  await workbench.commands.executeCommand('rocketbrain.desktop.newModuleDialog', 'C:\\Projects\\Ledger\\src');
  assert.deepEqual(workbench.events.find(event => event[0] === 'command' && event[1] === 'rocketbrain.java.newModule.start'), ['command', 'rocketbrain.java.newModule.start', 'C:\\Projects\\Ledger\\src']);
});
test('File New Projects Setup saves and removes a local project template with Cancel preserving storage', async () => {
  const calls = [], templates = [];
  const sourcePath = 'C:\\Projects\\Source';
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [{uri: {scheme: 'file', path: '/C:/Projects/Source', fsPath: sourcePath}, name: 'Source'}],
    externalCommands: {
      'rocketbrain.java.projectTemplates.save': input => {
        calls.push(['save', input]); templates.push({id: 'template-1', name: input.name, description: input.description});
        return {status: 'saved'};
      },
      'rocketbrain.java.projectTemplates.list': () => templates,
      'rocketbrain.java.projectTemplates.delete': id => {
        calls.push(['delete', id]); templates.splice(templates.findIndex(item => item.id === id), 1);
        return {status: 'deleted'};
      },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = label => descendants(workbench.root).find(element => element.attributes.get('aria-label') === label);
  const field = (container, label) => descendants(container).find(element => element.attributes.get('aria-label') === label);
  const button = (container, label) => descendants(container).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileNewProjectsSetupMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.saveProjectTemplateDialog'));
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileNewProjectsSetupMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.manageProjectTemplatesDialog'));
  await workbench.commands.executeCommand('rocketbrain.desktop.saveProjectTemplateDialog');
  let save = dialog('Save Project as Template');
  field(save, 'Template name').value = 'Starter'; field(save, 'Template description').value = 'Java setup';
  button(save, 'Cancel').click();
  assert.deepEqual(calls, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.saveProjectTemplateDialog');
  save = dialog('Save Project as Template');
  field(save, 'Template name').value = 'Starter'; field(save, 'Template description').value = 'Java setup';
  button(save, 'Save').click(); await flush(); await flush();
  assert.equal(dialog('Save Project as Template'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),
    ['save', {sourceRoot: sourcePath, name: 'Starter', description: 'Java setup'}]);
  await workbench.commands.executeCommand('rocketbrain.desktop.manageProjectTemplatesDialog');
  await flush(); await flush();
  const manage = dialog('Manage Project Templates');
  assert.ok(button(manage, 'Starter'));
  button(manage, 'Remove').click(); await flush(); await flush();
  assert.deepEqual(calls[1], ['delete', 'template-1']);
  assert.ok(descendants(manage).some(element => element.textContent === 'No saved project templates.'));
  button(manage, 'Close').click();
  assert.equal(dialog('Manage Project Templates'), undefined);
});

test('Save Project as Template Cancel aborts an in-progress save', async () => {
  const calls = [];
  let finishSave;
  const pendingSave = new Promise(resolve => {finishSave = resolve;});
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [{uri: {scheme: 'file', fsPath: 'C:\\Projects\\Source', path: '/C:/Projects/Source'}, name: 'Source'}],
    externalCommands: {
      'rocketbrain.java.projectTemplates.save': () => {calls.push('save'); return pendingSave;},
      'rocketbrain.java.projectTemplates.cancelSave': () => {
        calls.push('cancel'); finishSave({status: 'cancelled'}); return {status: 'cancel-requested'};
      },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Save Project as Template');
  const button = (container, label) => descendants(container).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.saveProjectTemplateDialog');
  const save = dialog();
  button(save, 'Save').click(); await flush();
  assert.deepEqual(calls, ['save']);
  button(save, 'Cancel').click(); await flush(); await flush();
  assert.deepEqual(calls, ['save', 'cancel']);
  assert.equal(dialog(), undefined);
});

test('File New Project routes to the Database project creator in DataGrip mode', async () => {
  const workbench = createWorkbench('datagrip');
  await workbench.commands.executeCommand('rocketbrain.desktop.newProjectDialog');
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.db.project.new'));
  assert.equal(workbench.root.children.some(child => child.className === 'rb-clone-backdrop'), false);
});

test('DataGrip Clone leaves the current project untouched on No and opens a new DataGrip window on Yes', async () => {
  const noted = [], opened = [], trust = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sql-repo' }),
      'rocketbrain.db.project.noteClonedDirectory': request => {
        noted.push(request); return { status: 'noted' };
      },
      'rocketbrain.openClonedProject': request => {
        opened.push(request); return { status: request.placement === 'attach' ? 'attached' : 'opening',
          model: 'datagrip', safeMode: request.safeMode };
      },
    },
    trustService: {
      async setUrisTrust(uris, trusted) { trust.push(['set', uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { trust.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeButtons = descendants(workbench.databaseHomeEditor).filter(element => element.tag === 'button')
    .map(element => element.attributes.get('aria-label'));
  assert.equal(homeButtons.includes('Clone Repository'), false, 'the observed Database Home has no Clone button');
  const menu = workbench.menus.find(row => row.id?.id === 'RocketbrainVcsMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.cloneRepositoryDialog');
  assert.ok(menu, 'the observed VCS menu owns the Clone entry');
  async function clone() {
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    field('URL').value = 'https://example.invalid/sql-repo.git'; field('URL').listeners.get('input')();
    field('Clone into').value = 'C:\\Projects\\sql-repo'; field('Clone into').listeners.get('input')();
    action('Clone').click(); await flush(); await flush();
    assert.ok(action('Yes'));
    return { dialog, action };
  }
  const first = await clone();
  first.action('No').click();
  assert.equal(descendants(workbench.root).includes(first.dialog), false);
  assert.equal(noted.length, 1);
  assert.deepEqual(opened, []);
  assert.deepEqual(trust, []);
  const declinedTrust = await clone();
  declinedTrust.action('Yes').click();
  declinedTrust.action("Don't Open").click();
  assert.equal(descendants(workbench.root).includes(declinedTrust.dialog), false);
  assert.deepEqual(opened, []);
  assert.deepEqual(trust, []);
  const second = await clone();
  second.action('Yes').click();
  second.action('Trust Project').click();
  second.action('New Window').click();
  await flush(); await flush();
  assert.deepEqual(trust, [['set', 'C:\\Projects\\sql-repo', true],
    ['check', 'C:\\Projects\\sql-repo']]);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].productMode, 'datagrip');
  assert.equal(opened[0].openInNewWindow, true);
  assert.equal(opened[0].safeMode, false);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.java.openProject'), false);
  const attachedClone = await clone();
  attachedClone.action('Yes').click();
  attachedClone.action('Trust Project').click();
  assert.ok(attachedClone.action('Attach'));
  attachedClone.action('Attach').click();
  await flush(); await flush();
  assert.equal(opened.length, 2);
  assert.equal(opened[1].placement, 'attach');
  assert.equal(opened[1].openInNewWindow, false);
  assert.equal(opened[1].productMode, 'datagrip');
  assert.equal(descendants(workbench.root).includes(attachedClone.dialog), false);
  assert.ok(workbench.events.some(event => event[0] === 'info' &&
    /directory attached to the current DataGrip project/.test(event[1])));
});

test('Clone follows each mode\'s configured project window policy after trust', async () => {
  for (const [mode, setting, policy, expectedNewWindow] of [
    ['intellij', 'rocketbrain.java.openProjectIn', 'newWindow', true],
    ['datagrip', 'rocketbrain.datagrip.openProjectIn', 'thisWindow', false],
  ]) {
    const opened = [];
    const destination = 'C:\\Projects\\sample';
    const workbench = createWorkbench(mode, false, 1, [], {
      configurationService: {
        keys: () => ({ default: [] }), inspect: () => ({}),
        getValue: key => key === setting ? policy : undefined,
      },
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination }),
        'rocketbrain.db.project.noteClonedDirectory': () => ({ status: 'noted' }),
        'rocketbrain.openClonedProject': request => {
          opened.push(request); return { status: 'opening', model: mode === 'datagrip' ? 'datagrip' : 'java' };
        },
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    field('URL').value = 'https://example.invalid/sample.git'; field('URL').listeners.get('input')();
    field('Clone into').value = destination; field('Clone into').listeners.get('input')();
    action('Clone').click(); await flush(); await flush();
    action('Yes').click();
    action('Trust Project').click(); await flush(); await flush();
    assert.equal(action('New Window'), undefined, `${mode} ${policy} must not ask again`);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].openInNewWindow, expectedNewWindow);
    assert.equal(opened[0].productMode, mode);
  }
});

test('DataGrip Clone offers Attach for the zero-folder default project and waits for its kind', async () => {
  for (const kind of ['default', 'none']) {
    let releaseKind;
    const pendingKind = new Promise(resolve => { releaseKind = resolve; });
    const opened = [], destination = 'C:\\Projects\\sample';
    const workbench = createWorkbench('datagrip', false, 0, [], {
      configurationService: {
        keys: () => ({ default: [] }), inspect: () => ({}),
        getValue: key => key === 'rocketbrain.datagrip.openProjectIn' ? 'newWindow' : undefined,
      },
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination }),
        'rocketbrain.db.project.noteClonedDirectory': () => ({ status: 'noted' }),
        'rocketbrain.db.project.currentKind': () => pendingKind,
        'rocketbrain.openClonedProject': request => {
          opened.push(request); return { status: request.placement === 'attach' ? 'attached' : 'opening',
            model: 'datagrip' };
        },
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    field('URL').value = 'https://example.invalid/sample.git'; field('URL').listeners.get('input')();
    field('Clone into').value = destination; field('Clone into').listeners.get('input')();
    action('Clone').click(); await flush(); await flush();
    action('Yes').click();
    action('Trust Project').click(); await flush();
    assert.equal(opened.length, 0, 'no folder changes while project kind is pending');
    releaseKind({ status: 'listed', projectKind: kind });
    await flush(); await flush();
    if (kind === 'default') {
      assert.ok(action('Attach'), 'virtual default project can receive a cloned folder');
      assert.equal(opened.length, 0, 'the choice remains explicit');
      action('Attach').click(); await flush(); await flush();
      assert.equal(opened[0].placement, 'attach');
    } else {
      assert.equal(action('Attach'), undefined);
      assert.equal(opened[0].placement, undefined);
    }
    assert.equal(opened.length, 1);
    assert.equal(opened[0].openInNewWindow, false);
    assert.equal(opened[0].productMode, 'datagrip');
    assert.equal(workbench.events.some(event => event[1] === 'vscode.openFolder'), false);
  }
});

test('DataGrip Settings stages a Git Directory Mapping until Apply', async () => {
  let mapped = false;
  const applied = [];
  const root = 'C:\\Projects\\sql-repo';
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', gitAvailable: true,
      revision: mapped ? 'rev2' : 'rev1', mappings: [{ path: root, directory: root, vcs: mapped ? 'Git' : '' }] }),
    'rocketbrain.db.project.applyDirectoryMappings': request => {
      applied.push(request); mapped = request.mappings.some(row => row.directory === root && row.vcs === 'Git');
      return { status: 'applied' };
    },
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  assert.ok(dialog);
  const text = () => descendants(dialog).map(element => element.textContent);
  assert.ok(text().includes('Version Control › Directory Mappings'));
  assert.ok(text().includes('None'));
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  action('Add…').click();
  const editor = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Add VCS Directory Mapping');
  assert.ok(editor);
  descendants(editor).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush(); await flush();
  assert.ok(text().includes('Git'));
  assert.equal(applied.length, 0);
  action('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.equal(applied[0].revision, 'rev1');
  assert.equal(mapped, true);
});

test('DataGrip Scopes Settings stages local names and patterns until Apply', async () => {
  let revision = 0, scopes = [];
  const saves = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.fileScopesState': () => ({ revision, scopes }),
    'rocketbrain.db.saveFileScopes': (next, expectedRevision) => {
      assert.equal(expectedRevision, revision);
      saves.push(next.map(row => ({ ...row })));
      scopes = next.map(row => ({ ...row })); revision++;
      return { revision, scopes };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element =>
    element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Appearance & Behavior › Scopes'));
  // orig-dg/settings-scopes-0236.png: Add, Delete, Copy Configuration and Save As above an empty list, no note.
  const toolbar = descendants(dialog()).find(element => element.className.includes('rb-file-scopes-toolbar'));
  assert.deepEqual(toolbar.children.map(element => [element.textContent, element.disabled]),
    [['Add Scope', false], ['Delete', true], ['Copy Configuration', true], ['Save As', true]]);
  assert.ok(descendants(dialog()).some(element => element.textContent === 'No scopes added.'));
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Pick a scope on the left to see and change it'));
  assert.equal(descendants(dialog()).some(element => element.className === 'rb-settings-note'), false);
  // orig-dg/settings-scopes-add-popup-0236.png and -add-new-0236.png.
  button(dialog(), 'Add Scope').click();
  const popup = descendants(dialog()).find(element => element.attributes.get('role') === 'menu');
  assert.equal(popup.attributes.get('aria-label'), 'Add Scope');
  assert.deepEqual(popup.children.map(element => element.textContent), ['Add Scope', 'Local']);
  button(dialog(), 'Local').click();
  assert.equal(child().attributes.get('aria-label'), 'Add New Scope');
  const scopeCss = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(scopeCss, /\.rb-scopes-name-dialog \{[^}]*width: 420px;[^}]*height: auto;[^}]*min-height: 0;[^}]*padding: 12px 14px;/,
    'Add New Scope is a small window like the original');
  assert.equal(field(child(), 'Scope name').value, 'Unnamed');
  assert.deepEqual(descendants(child()).filter(element => element.tag === 'button').map(element => element.textContent), ['OK', 'Cancel']);
  field(child(), 'Scope name').value = 'SQL Review';
  button(child(), 'Cancel').click();
  assert.equal(button(dialog(), 'Apply').disabled, true, 'child Cancel does not edit scopes');
  button(dialog(), 'Add Scope').click(); button(dialog(), 'Local').click();
  field(child(), 'Scope name').value = 'SQL Review';
  button(child(), 'OK').click();
  assert.equal(button(dialog(), 'Apply').disabled, false);
  field(dialog(), 'Pattern').value = 'file:src//*&&!file:src/private//*';
  field(dialog(), 'Pattern').listeners.get('input')();
  assert.equal(scopes.length, 0, 'settings edits remain staged');
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(saves.length, 1);
  assert.equal(scopes[0].name, 'SQL Review');
  assert.equal(scopes[0].pattern, 'file:src//*&&!file:src/private//*');
  assert.equal(button(dialog(), 'Apply').disabled, true);
  field(dialog(), 'Name').value = 'Unsaved Name';
  field(dialog(), 'Name').listeners.get('input')();
  button(dialog(), 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  assert.equal(field(dialog(), 'Name').value, 'SQL Review');
  button(dialog(), 'Delete').click();
  assert.equal(scopes.length, 1, 'removal stays staged');
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(scopes, []);
  button(dialog(), 'Cancel').click();
});

// IntelliJ IDEA has the same Scopes page (orig-idea/settings-scopes-0283.png); its Add Scope popup has Local and Shared
// (orig-idea/settings-scopes-add-popup-only-0284.png). Shared is disabled: Rocketbrain keeps no shared scopes.
test('IntelliJ IDEA Scopes Settings adds a local scope and shows Shared disabled', async () => {
  let revision = 0, scopes = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.db.fileScopesState': () => ({ revision, scopes }),
    'rocketbrain.db.saveFileScopes': (next, expectedRevision) => {
      assert.equal(expectedRevision, revision);
      scopes = next.map(row => ({ ...row })); revision++;
      return { revision, scopes };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Appearance & Behavior › Scopes'));
  button(dialog(), 'Add Scope').click();
  const popup = descendants(dialog()).find(element => element.className === 'rb-file-scopes-add-popup');
  assert.deepEqual(popup.children.slice(1).map(item => `${item.textContent}${item.disabled ? ' (disabled)' : ''}`),
    ['Local', 'Shared (disabled)']);
  button(dialog(), 'Local').click();
  descendants(child()).find(element => element.attributes.get('aria-label') === 'Scope name').value = 'Sources';
  button(child(), 'OK').click();
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(scopes.map(scope => scope.name), ['Sources']);
  button(dialog(), 'Cancel').click();
});

test('DataGrip Scopes Settings keeps an unsaved draft when project storage rejects Apply', async () => {
  let failOnce = true, stored = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.fileScopesState': () => ({ revision: 0, scopes: stored }),
    'rocketbrain.db.saveFileScopes': next => {
      if (failOnce) { failOnce = false; throw Error('project storage failed'); }
      stored = next.map(row => ({ ...row }));
      return { revision: 1, scopes: stored };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  button(dialog(), 'Add Scope').click(); button(dialog(), 'Local').click();
  descendants(child()).find(element => element.attributes.get('aria-label') === 'Scope name').value = 'Review';
  button(child(), 'OK').click();
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(stored, []);
  assert.equal(button(dialog(), 'Apply').disabled, false);
  assert.ok(descendants(dialog()).some(element => element.textContent?.includes('project storage failed')));
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(stored[0].name, 'Review');
  assert.equal(button(dialog(), 'Apply').disabled, true);
  button(dialog(), 'Cancel').click();
});

test('DataGrip TODO Settings keeps pattern and filter child edits staged until Apply', async () => {
  const defaults = [
    { id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
    { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false },
  ];
  const values = new Map([
    ['rocketbrain.database.todoPatterns', defaults],
    ['rocketbrain.database.todoFilters', []],
    ['rocketbrain.database.todoMultiline', true],
  ]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...values.keys()] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element =>
    element.attributes.get('aria-label') === label);
  const tool = (table, label) => descendants(dialog()).filter(element => element.className === 'rb-dbmisc-frame')
    [table === 'Patterns' ? 0 : 1].children[0].children.find(element => element.title === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Editor › TODO'));
  tool('Patterns', 'Add').click();
  field(child(), 'Pattern').value = '\\bOPTIMIZE\\b.*';
  button(child(), 'Cancel').click();
  assert.equal(button(dialog(), 'Apply').disabled, true, 'child Cancel leaves no draft');
  tool('Patterns', 'Add').click();
  field(child(), 'Pattern').value = '\\bOPTIMIZE\\b.*';
  field(child(), 'Icon').value = 'star';
  field(child(), 'Case sensitive').checked = true;
  button(child(), 'OK').click();
  assert.equal(button(dialog(), 'Apply').disabled, false);
  tool('Filters', 'Add').click();
  field(child(), 'Name').value = 'Optimization';
  field(child(), '\\bOPTIMIZE\\b.*').checked = true;
  field(child(), '\\bOPTIMIZE\\b.*').listeners.get('change')();
  button(child(), 'OK').click();
  assert.equal(writes.length, 0);
  button(dialog(), 'Apply').click(); await flush();
  assert.deepEqual(writes.map(row => row[0]),
    ['rocketbrain.database.todoPatterns', 'rocketbrain.database.todoFilters']);
  assert.equal(values.get('rocketbrain.database.todoPatterns')[2].caseSensitive, true);
  assert.deepEqual(JSON.parse(JSON.stringify(values.get('rocketbrain.database.todoFilters'))),
    [{ name: 'Optimization', patterns: [values.get('rocketbrain.database.todoPatterns')[2].id] }]);
  button(dialog(), 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  assert.ok(descendants(dialog()).some(element => element.textContent?.includes('Optimization')));
  button(dialog(), 'Cancel').click();
});

// Apply follows what would change: a pattern added and removed again leaves the saved settings as they were, so Apply goes off
// (the installed 0.283.0 kept it on).
test('TODO Settings turns Apply off again when an added pattern is removed', async () => {
  const values = new Map([
    ['rocketbrain.database.todoPatterns', [{ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false }]],
    ['rocketbrain.database.todoFilters', []],
    ['rocketbrain.database.todoMultiline', true],
  ]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...values.keys()] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element => element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element => element.attributes.get('aria-label') === label);
  const tool = label => descendants(dialog()).filter(element => element.className === 'rb-dbmisc-frame')[0]
    .children[0].children.find(element => element.title === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  assert.equal(button(dialog(), 'Apply').disabled, true);
  tool('Add').click();
  field(child(), 'Pattern').value = '\\bNOTE\\b.*';
  button(child(), 'OK').click();
  assert.equal(button(dialog(), 'Apply').disabled, false, 'a new pattern is something to apply');
  tool('Remove').click();
  assert.equal(button(dialog(), 'Apply').disabled, true, 'with it removed again there is nothing to apply');
  button(dialog(), 'OK').click(); await flush();
  assert.deepEqual(writes, [], 'OK writes nothing');
});

test('DataGrip TODO Settings restores both user settings after a partial filter write', async () => {
  const defaults = [
    { id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
    { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false },
  ];
  const originalFilters = [{ name: 'Fixes', patterns: ['fixme'] }];
  const values = new Map([
    ['rocketbrain.database.todoPatterns', defaults],
    ['rocketbrain.database.todoFilters', originalFilters],
    ['rocketbrain.database.todoMultiline', true],
  ]);
  const writes = [];
  let failFilterOnce = true;
  const configurationService = {
    keys: () => ({ default: [...values.keys()] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
    async updateValue(key, value) {
      writes.push(key);
      values.set(key, value);
      if (key === 'rocketbrain.database.todoFilters' && failFilterOnce) {
        failFilterOnce = false;
        throw new Error('simulated write failure after mutation');
      }
    },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element =>
    element.attributes.get('aria-label') === label);
  const tool = (table, label) => descendants(dialog()).filter(element => element.className === 'rb-dbmisc-frame')
    [table === 'Patterns' ? 0 : 1].children[0].children.find(element => element.title === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  tool('Patterns', 'Add').click();
  field(child(), 'Pattern').value = '\\bOPTIMIZE\\b.*';
  button(child(), 'OK').click();
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(writes, [
    'rocketbrain.database.todoPatterns', 'rocketbrain.database.todoFilters',
    'rocketbrain.database.todoFilters', 'rocketbrain.database.todoPatterns',
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(values.get('rocketbrain.database.todoPatterns'))), defaults);
  assert.deepEqual(JSON.parse(JSON.stringify(values.get('rocketbrain.database.todoFilters'))), originalFilters);
  assert.equal(button(dialog(), 'Apply').disabled, false, 'failed change remains available for retry');
  assert.ok(descendants(dialog()).some(element =>
    element.textContent?.includes('Previous settings restored.')));
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(values.get('rocketbrain.database.todoPatterns').length, 3);
  button(dialog(), 'Cancel').click();
});

test('DataGrip TODO button opens the bottom panel and appears in View Tool Windows', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const todo = workbench.button('TODO');
  assert.ok(todo);
  todo.click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-db-todo'));
  assert.ok(workbench.menus.some(entry => entry.item.command?.title === 'TODO'));
});

// IntelliJ IDEA lists TODO under View > Tool Windows; once opened its button stays at the top of the lower left group, above Run
// (orig-idea/todo-toolwindow-0281.png and todo-toolwindow-hidden-0281.png).
test('IntelliJ IDEA TODO opens from View Tool Windows and then stays on the lower bar above Run', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const todo = workbench.javaBottomTools.children[2];
  assert.equal(todo.attributes.get('aria-label'), 'TODO');
  assert.equal(todo.hidden, true, 'TODO is not on the bar before it is opened');
  const entry = workbench.menus.find(({ id, item }) => id?.id === 'RocketbrainToolWindowsMenu' && item.command?.title === 'TODO');
  assert.ok(entry, 'TODO is in View > Tool Windows');
  await workbench.commands.executeCommand(entry.item.command.id); await flush();
  assert.deepEqual(workbench.events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain-db-todo']);
  assert.equal(todo.hidden, false, 'TODO stays on the bar once it has been opened');
});

test('DataGrip Notifications button, Settings Cancel and Apply use the live panel and balloon location', async () => {
  const balloonKey = 'rocketbrain.database.displayBalloonNotifications';
  const locationKey = 'workbench.notifications.position';
  const values = new Map([[balloonKey, true], [locationKey, 'bottom-right']]);
  const writes = [];
  let onConfigurationChange;
  const configurationService = {
    keys: () => ({ default: [balloonKey, locationKey] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: key === balloonKey ? true : 'bottom-right', userValue: values.get(key) }),
    onDidChangeConfiguration(listener) { onConfigurationChange = listener; return { dispose() {} }; },
    async updateValue(key, value, target) {
      writes.push([key, value, target]); values.set(key, value);
      onConfigurationChange?.({ affectsConfiguration: requested => requested === key });
    }
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await flush();
  const notifications = workbench.button('Notifications');
  assert.ok(notifications);
  notifications.click(); await flush();
  assert.ok(workbench.events.some(([kind, id]) => kind === 'open-container' &&
    id === 'workbench.view.extension.rocketbrain-db-notifications'));
  assert.ok(workbench.menus.some(entry => entry.item.command?.title === 'Notifications'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = name => descendants(dialog()).find(element => element.attributes.get('aria-label') === name);
  const button = name => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === name);
  const stage = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'notifications' });
    assert.ok(dialog());
    assert.ok(descendants(dialog()).some(element => element.textContent === 'Notifications'));
    field('Display balloon notifications').checked = false;
    field('Display balloon notifications').listeners.get('change')();
    field('Notification location').value = 'top-right';
    field('Notification location').listeners.get('change')();
  };
  await stage(); button('Cancel').click();
  assert.deepEqual(writes, []);
  assert.equal(workbench.root.dataset.rocketbrainDatabaseBalloons, 'shown');
  await stage(); button('Apply').click(); await flush();
  assert.deepEqual(writes, [[balloonKey, false, 2], [locationKey, 'top-right', 2]]);
  assert.equal(workbench.root.dataset.rocketbrainDatabaseBalloons, 'hidden');
  assert.equal(values.get(locationKey), 'top-right');
  button('Cancel').click();
});

test('DataGrip Notifications timeline snapshots and clear actions use only current native entries', async () => {
  const items = [
    { severity: 3, message: { raw: '<query failed>' }, source: 'Database', close() { items.splice(items.indexOf(this), 1); } },
    { severity: 1, message: { raw: 'Connected' }, source: 'Database', close() { items.splice(items.indexOf(this), 1); } },
  ];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    notificationService: { model: { notifications: items }, error: assert.fail, info() {} }
  });
  const snapshot = await workbench.commands.executeCommand('rocketbrain.desktop.notificationsSnapshot');
  assert.equal(snapshot.available, true);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.notifications.map(item => item.message))),
    ['<query failed>', 'Connected']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.notificationClearOne', snapshot.notifications[0].id), true);
  assert.equal(items.length, 1);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.notificationClearOne', snapshot.notifications[0].id), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.notificationsClearAll'), true);
  assert.equal(items.length, 0);
  // Only a link of our own is told and opened; it stands at its place in the text.
  items.push({ severity: 1, message: { raw: 'It is saved.', linkedText: { nodes: ['It is ', { label: 'saved', href: 'command:rocketbrain.desktop.diagnosticFile?4' }, '.'] } }, close() {} },
    { severity: 1, message: { raw: 'See more', linkedText: { nodes: ['See ', { label: 'more', href: 'https://example.invalid' }] } }, close() {} });
  const [own, other] = JSON.parse(JSON.stringify((await workbench.commands.executeCommand('rocketbrain.desktop.notificationsSnapshot')).notifications));
  assert.deepEqual([own.parts, other.parts], [['It is ', { label: 'saved' }, '.'], undefined]);
  const press = (id, index) => workbench.commands.executeCommand('rocketbrain.desktop.notificationLink', id, index);
  assert.deepEqual([await press(own.id, 1), await press(own.id, 0), await press(other.id, 1), await press(99, 1)], [true, false, false, false]);
});

test('DataGrip mapping Remove, Edit and Ignore follow Settings Cancel and Apply', async () => {
  const root = 'C:\\Projects\\attached-db';
  let mapped = true;
  let configured = true;
  let ignoredRoots = [];
  let revision = 1;
  const applied = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', gitAvailable: true,
      revision: `rev${revision}`, ignoredRoots, unregisteredRoots: mapped ? [] : [root],
      mappings: [{ path: root, directory: root, vcs: mapped ? 'Git' : '', detected: true, configured }] }),
    'rocketbrain.db.project.applyDirectoryMappings': request => {
      applied.push(request);
      mapped = request.mappings.some(row => row.directory === root && row.vcs === 'Git');
      configured = request.mappings.some(row => row.directory === root);
      ignoredRoots = [...request.ignoredRoots]; revision++;
      return { status: 'applied' };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const open = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
    await flush(); await flush();
  };
  await open();
  descendants(dialog()).find(element => element.attributes.get('aria-label') === `Mapping ${root}`).click();
  await flush();
  action('Remove').click(); await flush();
  assert.equal(applied.length, 0);
  action('Cancel').click();
  assert.equal(applied.length, 0, 'Cancel must discard the staged removal');

  await open();
  descendants(dialog()).find(element => element.attributes.get('aria-label') === `Mapping ${root}`).click();
  await flush();
  action('Edit…').click();
  const editor = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Edit VCS Directory Mapping');
  assert.ok(editor);
  descendants(editor).find(element => element.attributes.get('aria-label') === 'VCS').value = 'None';
  descendants(editor).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush(); await flush();
  assert.equal(applied.length, 0);
  action('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.equal(mapped, false);
  assert.ok(action('Ignore'));
  action('Ignore').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(ignoredRoots, [root]);
  assert.equal(applied.length, 2);
  assert.equal(descendants(dialog()).some(element => element.attributes.get('aria-label') === `Mapping ${root}`), false);
  assert.ok(action('Unignore'));
  action('Unignore').click(); await flush(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(ignoredRoots, []);
  assert.equal(applied.length, 3);
});

test('DataGrip Settings keeps a staged mapping when Apply reports a stale revision', async () => {
  const root = 'C:\\Projects\\stale-db';
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', revision: 'old',
      gitAvailable: true, mappings: [{ path: root, directory: root, vcs: '', configured: false }] }),
    'rocketbrain.db.project.applyDirectoryMappings': () => ({ status: 'failed',
      message: 'Directory mappings changed while Settings was open. Reopen Settings.' }),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  action('Add…').click();
  const editor = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Add VCS Directory Mapping');
  descendants(editor).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.ok(descendants(dialog).some(element => String(element.textContent || '').includes('Reopen Settings.')));
  assert.equal(action('Apply').disabled, false, 'the uncommitted choice remains available for review');
});

test('DataGrip Settings shows a saved Git choice when Git activation is temporarily unavailable', async () => {
  const root = 'C:\\Projects\\offline-db';
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', revision: 'rev1',
      gitAvailable: false, mappings: [{ path: root, directory: root, vcs: '',
        configured: true, configuredVcs: 'Git', detected: false }] }),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const row = descendants(dialog).find(element => element.attributes.get('aria-label') === `Mapping ${root}`);
  assert.ok(row);
  assert.ok(descendants(row).some(element => element.textContent === 'Git'));
  assert.ok(descendants(dialog).some(element => element.textContent === 'Git integration is unavailable.'));
});

test('DataGrip default project shows an attached clone in Directory Mappings and disables Add when empty', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const create = mappings => createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', projectKind: 'default',
      gitAvailable: true, revision: 'rev1', mappings }),
  } });
  const empty = create([]);
  await empty.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const emptyDialog = descendants(empty.root).find(element => element.attributes.get('aria-label') === 'Settings');
  assert.ok(emptyDialog);
  assert.equal(descendants(emptyDialog).find(element => element.tag === 'button' && element.textContent === 'Add…').disabled, true);
  const attached = create([{ path: 'C:\\Projects\\cloned-db', vcs: '' }]);
  await attached.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const dialog = descendants(attached.root).find(element => element.attributes.get('aria-label') === 'Settings');
  assert.ok(dialog);
  assert.ok(descendants(dialog).some(element => element.textContent === 'C:\\Projects\\cloned-db'));
  assert.equal(descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Add…').disabled, false);
});

test('Alt+Backtick VCS Operations opens before Git exists and reaches version control setup in both modes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode, false, 1, [], { externalCommands: {
      [mode === 'intellij' ? 'rocketbrain.idea.vcs.directoryMappings' :
        'rocketbrain.db.project.directoryMappings']: () => mode === 'intellij' ?
        { status: 'listed', projectRoot: 'C:\\Projects\\sample', gitAvailable: true, mappings: [] } :
        { status: 'listed', gitAvailable: true, mappings: [{ path: 'C:\\Projects\\sample', vcs: '' }] },
    } });
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
    assert.ok(popup);
    const actions = descendants(popup).filter(item => item.tag === 'button');
    const action = label => actions.find(item => item.textContent === label);
    assert.equal(action('Enable Version Control Integration…').disabled, false);
    assert.equal(action('Commit…').disabled, true);
    assert.equal(action('Update Project…').disabled, true);
    assert.equal(action('Directory Mappings…').disabled, false);
    action('Enable Version Control Integration…').click();
    await flush(); await flush();
    assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
    assert.ok(descendants(workbench.root).some(item =>
      item.attributes.get('aria-label') === 'Enable Version Control Integration'));
  }
});

test('VCS Operations Push opens Push Commits in both modes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode, false, 1, [], { externalCommands: { 'rocketbrain.desktop.git': () => undefined } });
    workbench.updateContext('gitOpenRepositoryCount', 1);
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
    assert.ok(popup);
    const push = descendants(popup).find(item => item.tag === 'button' && item.textContent === 'Push…');
    assert.equal(push.disabled, false);
    push.click();
    await flush();
    assert.deepEqual(workbench.events.filter(([kind, id]) => kind === 'command' && id === 'rocketbrain.desktop.git'), [['command', 'rocketbrain.desktop.git', 'push']]);
  }
});

test('DataGrip virtual default routes VCS Operations to project creation without enabling Git', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const popupOf = workbench => descendants(workbench.root).find(item =>
    item.attributes.get('aria-label') === 'VCS Operations');
  const projectCommands = ['rocketbrain.db.project.new', 'rocketbrain.db.project.open'];
  for (const projectCommand of projectCommands) {
    const profileStorage = new Map();
    const workbench = createWorkbench('datagrip', false, 0, [], {
      firstRun: true, profileStorage,
      externalCommands: { [projectCommand]: () => undefined },
    });
    await flush();
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    assert.equal(popupOf(workbench), undefined, 'the unfinished first-run choice is not a default project');
    descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Skip Import').click();
    await flush();
    workbench.updateContext('gitOpenRepositoryCount', 1);
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = popupOf(workbench);
    assert.ok(popup);
    assert.match(descendants(popup).find(item => item.tag === 'p').textContent,
      /default project has no project folder.*Create or open a project/);
    const action = label => descendants(popup).find(item => item.tag === 'button' && item.textContent === label);
    assert.equal(action('Enable Version Control Integration…').disabled, true);
    assert.equal(action('New Project…').disabled, false);
    assert.equal(action('Open Project…').disabled, false);
    assert.equal(action('Commit…'), undefined);
    action('Enable Version Control Integration…').click(); await flush();
    assert.ok(popupOf(workbench), 'disabled Enable leaves the project choice open');
    assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.desktop.enableVersionControlIntegration'), false);
    action(projectCommand === 'rocketbrain.db.project.new' ? 'New Project…' : 'Open Project…').click();
    await flush();
    assert.equal(popupOf(workbench), undefined);
    assert.equal(workbench.events.filter(event => event[1] === projectCommand).length, 1);
    assert.equal(workbench.events.some(event => ['rocketbrain.db.project.mapGitDirectory', 'git.init']
      .includes(event[1])), false);
  }
  const java = createWorkbench('intellij', false, 0);
  await java.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  assert.equal(popupOf(java), undefined, 'an empty Java window does not inherit DataGrip default behavior');
});

test('VCS Operations cannot enable integration after its project folder closes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const workbench = createWorkbench('datagrip');
  await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
  const enable = descendants(popup).find(item => item.tag === 'button' &&
    item.textContent === 'Enable Version Control Integration…');
  assert.equal(enable.disabled, false);
  workbench.updateContext('workspaceFolderCount', 0);
  enable.click(); await flush();
  assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.desktop.enableVersionControlIntegration'), false);
});

test('VCS Operations searches actions and routes existing Git actions to the active product', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode);
    workbench.updateContext('gitOpenRepositoryCount', 1);
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
    const search = descendants(popup).find(item => item.attributes.get('aria-label') === 'Search VCS actions');
    search.value = 'commit'; search.listeners.get('input')();
    const commit = descendants(popup).find(item => item.tag === 'button' && item.textContent === 'Commit…');
    assert.equal(commit.disabled, false);
    assert.equal(descendants(popup).some(item => item.textContent === 'Update Project…'), false);
    commit.click(); await flush();
    assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
    assert.ok(workbench.events.some(event => event[1] ===
      (mode === 'intellij' ? 'rocketbrain.vcs.commit.show' : 'git.commit')));
  }
});

test('VCS Operations opens Directory Mappings at its settings page and Escape restores focus', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', gitAvailable: true,
      mappings: [{ path: 'C:\\Projects\\sql-repo', vcs: '' }] }),
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  let popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
  const settings = descendants(popup).find(item => item.textContent === 'Directory Mappings…');
  settings.click(); await flush(); await flush();
  assert.ok(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'Settings'));
  const closeSettings = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  descendants(closeSettings).find(item => item.tag === 'button' && item.textContent === 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
  popup.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
});

test('IntelliJ Settings stages Git mapping edits until Apply and VCS enablement uses its own dialog', async () => {
  const root = 'C:\\Projects\\java-repo';
  let mappings = [{ directory: root, vcs: 'Git', valid: true }];
  const applied = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.idea.vcs.directoryMappings': () => ({ status: 'listed', projectRoot: root,
      gitAvailable: true, mappings, unregisteredRoots: [], ignoredRoots: [] }),
    'rocketbrain.idea.vcs.applyDirectoryMappings': request => {
      applied.push(request);
      mappings = request.mappings.map(row => ({ ...row, valid: true }));
      return { status: 'applied' };
    },
    'rocketbrain.idea.vcs.enableVersionControlIntegration': () => {
      applied.push({ mappings: [{ directory: root, vcs: 'Git' }], ignoredRoots: [] });
      return { status: 'enabled', initialized: true };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = (host, label) => descendants(host).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  assert.ok(dialog());
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Version Control › Directory Mappings'));
  action(dialog(), `Mapping ${root}`)?.click();
  const mappingRow = descendants(dialog()).find(element => element.attributes.get('aria-label') === `Mapping ${root}`);
  assert.ok(mappingRow);
  mappingRow.click(); await flush();
  action(dialog(), 'Edit…').click();
  const editor = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Edit VCS Directory Mapping');
  assert.ok(editor);
  const vcs = descendants(editor).find(element => element.attributes.get('aria-label') === 'VCS');
  vcs.value = 'None';
  action(editor, 'OK').click(); await flush();
  assert.equal(applied.length, 0, 'editing the visible row must not persist before Apply');
  action(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.equal(applied[0].mappings[0].vcs, 'None');
  action(dialog(), 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.enableVersionControlIntegration');
  await flush();
  const enable = descendants(workbench.root).find(element =>
    element.attributes.get('aria-label') === 'Enable Version Control Integration');
  assert.ok(enable);
  action(enable, 'OK').click(); await flush(); await flush();
  assert.equal(applied.length, 2);
  assert.equal(applied[1].mappings[0].vcs, 'Git');
});

test('IntelliJ ignored Git roots can be restored from Settings before or after Apply', async () => {
  const root = 'C:\\Projects\\ignored-repo';
  let ignoredRoots = [];
  const applied = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.idea.vcs.directoryMappings': () => ({ status: 'listed', projectRoot: root,
      gitAvailable: true, mappings: [{ directory: root, vcs: 'None' }],
      unregisteredRoots: [root], ignoredRoots }),
    'rocketbrain.idea.vcs.applyDirectoryMappings': request => {
      applied.push(request); ignoredRoots = request.ignoredRoots; return { status: 'applied' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  action('Ignore').click(); await flush();
  assert.ok(action('Unignore'));
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(Array.from(applied[0].ignoredRoots), [root]);
  assert.ok(action('Unignore'));
  action('Unignore').click(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(Array.from(applied[1].ignoredRoots), []);
});

test('IntelliJ GitHub Settings exposes all three account routes and validates Enterprise token generation', async () => {
  const authenticate = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => {
      authenticate.push(request);
      return { status: 'cancelled', message: 'Sign-in cancelled.' };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  const find = (host, predicate) => descendants(host).find(predicate);
  const button = (host, label) => find(host, item => item.tag === 'button' && item.textContent === label);
  const field = (host, label) => find(host, item => item.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.ok(find(dialog(), item => item.attributes.get('aria-label') === 'Version Control > GitHub'));
  assert.ok(find(dialog(), item => item.attributes.get('aria-label') === 'GitHub accounts'));
  button(dialog(), 'Add').click();
  const choices = ['Log In via GitHub', 'Log In with Token', 'Log In to GitHub Enterprise'];
  for (const choice of choices) assert.equal(button(dialog(), choice).attributes.get('role'), 'menuitem');
  button(dialog(), 'Log In to GitHub Enterprise').click();
  let accountDialog = field(workbench.root, 'Add GitHub Enterprise Account');
  assert.equal(accountDialog.attributes.get('aria-modal'), 'true');
  const server = field(accountDialog, 'Server');
  const token = field(accountDialog, 'Token');
  assert.equal(token.type, 'password');
  assert.equal(button(accountDialog, 'Generate').disabled, true);
  server.value = 'ghe.example.com'; server.listeners.get('input')();
  assert.equal(button(accountDialog, 'Generate').disabled, false);
  button(accountDialog, 'Generate').click(); await flush();
  const opened = workbench.events.find(event => event[1] === 'vscode.open');
  assert.equal(opened[2].toString(), 'https://ghe.example.com/settings/tokens/new');
  server.value = 'http://ghe.example.com'; server.listeners.get('input')();
  assert.equal(button(accountDialog, 'Generate').disabled, true);
  button(accountDialog, 'Cancel').click(); await flush();
  assert.equal(field(workbench.root, 'Add GitHub Enterprise Account'), undefined);
  assert.deepEqual(authenticate, [], 'cancel before saving must not authenticate');

  button(dialog(), 'Add').click(); button(dialog(), 'Log In with Token').click();
  accountDialog = field(workbench.root, 'Add GitHub Account');
  assert.ok(accountDialog);
  assert.equal(field(accountDialog, 'Server'), undefined, 'public GitHub uses its fixed host');
  assert.equal(field(accountDialog, 'Token').type, 'password');
  button(accountDialog, 'Generate').click(); await flush();
  assert.equal(workbench.events.filter(event => event[1] === 'vscode.open').at(-1)[2].toString(),
    'https://github.com/settings/tokens/new');
  button(accountDialog, 'Cancel').click(); await flush();

  button(dialog(), 'Add').click(); button(dialog(), 'Log In via GitHub').click(); await flush();
  assert.equal(authenticate.length, 1);
  assert.equal(authenticate[0].provider, 'github');
  assert.equal(authenticate[0].server, 'https://github.com');
  assert.equal(authenticate[0].token, undefined);
  assert.ok(find(dialog(), item => item.textContent === 'Sign-in cancelled.'));
  button(dialog(), 'Cancel').click();
});

test('IntelliJ GitHub Settings stores a selected account, switches project default, and removes only the selected account', async () => {
  let accounts = [{ id: 'github:alice', provider: 'github', server: 'https://github.com',
    accountLabel: 'alice', source: 'saved', defaultForProject: true },
  { id: 'enterprise:bob', provider: 'githubEnterprise', server: 'https://ghe.example.com',
    accountLabel: 'bob', source: 'external', defaultForProject: false }];
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts }),
    'rocketbrain.cloneAuthenticate': request => {
      calls.push(['authenticate', request]);
      accounts = [...accounts, { id: 'github:carol', provider: 'github', server: 'https://github.com',
        accountLabel: 'carol', source: 'saved', defaultForProject: false }];
      return { status: 'connected', accountId: 'github:carol' };
    },
    'rocketbrain.cloneSetDefaultAccount': request => {
      calls.push(['default', request]);
      accounts = accounts.map(account => ({ ...account, defaultForProject: account.id === request.accountId }));
      return { status: 'selected', accountId: request.accountId };
    },
    'rocketbrain.cloneRemoveAccount': request => {
      calls.push(['remove', request]);
      accounts = accounts.filter(account => account.id !== request.accountId);
      return { status: 'removed', accountId: request.accountId };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  const find = (host, predicate) => descendants(host).find(predicate);
  const button = (host, label) => find(host, item => item.tag === 'button' && item.textContent === label);
  const field = (host, label) => find(host, item => item.attributes.get('aria-label') === label);
  const row = accountLabel => find(dialog(), item => item.tag === 'button' &&
    item.attributes.get('aria-label')?.startsWith(`${accountLabel} · `));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.ok(row('alice')); assert.ok(row('bob'));
  row('bob').click();
  assert.equal(button(dialog(), 'Remove').disabled, true, 'external credentials cannot be deleted locally');
  button(dialog(), 'Add').click(); button(dialog(), 'Log In with Token').click();
  const accountDialog = field(workbench.root, 'Add GitHub Account');
  field(accountDialog, 'Token').value = 'test-secret-do-not-render';
  button(accountDialog, 'Add Account').click(); await flush(); await flush();
  assert.equal(calls[0][0], 'authenticate');
  assert.equal(calls[0][1].token, 'test-secret-do-not-render');
  assert.equal(calls[0][1].rememberToken, true);
  assert.ok(row('carol'));
  assert.equal(field(workbench.root, 'Add GitHub Account'), undefined);
  assert.equal(descendants(dialog()).some(item => String(item.textContent || '').includes('test-secret-do-not-render') ||
    String(item.value || '').includes('test-secret-do-not-render')), false, 'token must not appear in account list');
  row('carol').click();
  button(dialog(), 'Set as Default').click(); await flush(); await flush();
  assert.equal(calls[1][0], 'default');
  assert.equal(calls[1][1].accountId, 'github:carol');
  assert.equal(accounts.find(account => account.id === 'github:carol').defaultForProject, true);
  row('carol').click();
  button(dialog(), 'Remove').click(); await flush(); await flush();
  assert.equal(calls[2][0], 'remove');
  assert.equal(calls[2][1].accountId, 'github:carol');
  assert.equal(row('carol'), undefined);
  assert.ok(row('alice'));
  assert.ok(row('bob'));
  button(dialog(), 'Cancel').click();
});

test('IntelliJ GitHub Settings keeps failed authentication out of the account list', async () => {
  let saved = 0;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => { saved++; return { status: 'error', message: 'Invalid token.' }; },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  const find = (host, predicate) => descendants(host).find(predicate);
  const button = (host, label) => find(host, item => item.tag === 'button' && item.textContent === label);
  const field = (host, label) => find(host, item => item.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  button(dialog(), 'Add').click(); button(dialog(), 'Log In with Token').click();
  const accountDialog = field(workbench.root, 'Add GitHub Account');
  field(accountDialog, 'Token').value = 'invalid-test-secret';
  button(accountDialog, 'Add Account').click(); await flush();
  assert.equal(saved, 1);
  assert.ok(find(accountDialog, item => item.textContent === 'Invalid token.'));
  assert.equal(field(accountDialog, 'Token').value, '');
  assert.ok(find(dialog(), item => item.textContent === 'No GitHub accounts.'));
  button(accountDialog, 'Cancel').click();
  button(dialog(), 'Cancel').click();
});

test('a late VCS mapping response cannot open an IntelliJ dialog after switching to DataGrip', async () => {
  let resolveList;
  const pending = new Promise(resolve => { resolveList = resolve; });
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.idea.vcs.directoryMappings': () => pending
  } });
  const opening = workbench.commands.executeCommand('rocketbrain.desktop.enableVersionControlIntegration');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  resolveList({ status: 'listed', projectRoot: 'C:\\Projects\\java-repo', gitAvailable: true,
    mappings: [], ignoredRoots: [] });
  await opening; await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.equal(descendants(workbench.root).some(element =>
    element.attributes.get('aria-label') === 'Enable Version Control Integration'), false);
});

test('Clone opens a trusted project only after the native trust transition and effective check', async () => {
  let finishTrust;
  const trustTransition = new Promise(resolve => { finishTrust = resolve; });
  const trustEvents = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
      'rocketbrain.openClonedProject': () => ({ status: 'opening' }),
    },
    trustService: {
      async setUrisTrust(uris, trusted) {
        trustEvents.push(['set', uris[0].fsPath, trusted]);
        await trustTransition;
      },
      async getUriTrustInfo(uri) { trustEvents.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const { action } = await completeSyntheticClone(workbench);
  action('Trust Project').click();
  await flush();
  assert.deepEqual(trustEvents, [['set', 'C:\\Projects\\sample', true]]);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.openClonedProject'), false);
  finishTrust();
  await flush();
  await flush();
  assert.deepEqual(trustEvents.at(-1), ['check', 'C:\\Projects\\sample']);
  const opened = workbench.events.find(event => event[1] === 'rocketbrain.openClonedProject');
  assert.ok(opened);
  assert.equal(opened[2].safeMode, false);
});

test('Clone distinguishes opened folders from Java import completion in its result notice', async () => {
  for (const result of [
    { status: 'opening', requiresContinuation: true },
    { status: 'opening', model: 'folder', requiresContinuation: false },
    { status: 'imported' },
    { status: 'imported', completeness: 'partial' },
    { status: 'source-indexed' },
    { status: 'review-required' },
    { status: 'review-required', reason: 'source-roots-unobserved',
      expectedJavaRoots: 16, observedJavaRoots: 15, unobservedJavaRoots: 1,
      reviewedModules: 15, observedModules: 15, unobservedReviewedModules: 0,
      noNewJdtComponent: true },
  ]) {
    const workbench = createWorkbench('intellij', false, 0, [], {
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
        'rocketbrain.openClonedProject': () => result,
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    const { action, dialog, descendants } = await completeSyntheticClone(workbench);
    action('Trust Project').click();
    await flush(); await flush();
    assert.equal(descendants(workbench.root).includes(dialog), false);
    const notice = workbench.events.find(event => event[0] === 'info')?.[1];
    assert.ok(notice);
    if (result.requiresContinuation) assert.match(notice, /Java import continues.*Java Projects/);
    else if (result.model === 'folder') assert.match(notice, /build file with Import Project/);
    else if (result.status === 'source-indexed') assert.match(notice, /source index attached.*model import remains incomplete/);
    else if (result.status === 'imported' && result.completeness === 'partial')
      assert.match(notice, /components are available, but the full Gradle model is unverified/);
    else if (result.status === 'review-required' && result.reason === 'source-roots-unobserved')
      assert.match(notice, /JDT reported 15\/15 reviewed Java modules and 15\/16 reviewed Java source roots\. No new JDT project component was observed during this import attempt\. Java import needs review/);
    else if (result.status === 'review-required')
      assert.match(notice, /Repository cloned\. Java import needs review in Java Projects\./);
    else assert.match(notice, /Java project imported/);
  }
});

test('Open Project trust dialog follows observed choices and confirms the chosen scope', async () => {
  const state = new Map(), calls = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    trustService: {
      async setUrisTrust(uris, trusted) { calls.push(['set', uris[0].fsPath, trusted]); state.set(uris[0].fsPath, trusted); },
      async getUriTrustInfo(uri) { calls.push(['get', uri.fsPath]); return { uri,
        trusted: [...state].some(([scope, value]) => value === true &&
          (scope === uri.fsPath || uri.fsPath.startsWith(scope + '\\'))) }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-one' });
  await flush();
  const dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  assert.ok(dialog);
  const all = descendants(dialog);
  assert.equal(dialog.attributes.get('aria-label'), "Trust and Open Project 'maven-one'?");
  assert.ok(all.some(item => item.textContent === "Trust all projects in 'Projects' folder"));
  assert.ok(all.some(item => String(item.textContent || '').includes('Safe Mode')));
  const buttons = all.filter(item => item.tag === 'button').map(item => item.textContent);
  assert.deepEqual(buttons, ['?', 'Trust Project', 'Preview in Safe Mode', "Don't Open"]);
  const check = all.find(item => item.tag === 'input' && !item.disabled);
  assert.equal(check.checked, false);
  check.checked = true;
  all.find(item => item.textContent === 'Trust Project').click();
  const result = await pending;
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { status: 'trusted', path: 'C:\\Projects\\maven-one' });
  assert.ok(calls.some(call => call[0] === 'set' && call[1] === 'C:\\Projects' && call[2] === true));
  assert.equal(descendants(workbench.root).includes(dialog), false);
});

test('Open or Import Project shows the observed Maven and Eclipse radio choices', async () => {
  const workbench = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\mixed-app', models: [
    { file: 'pom.xml', model: 'maven', label: 'Maven project' },
    { file: '.project', model: 'eclipse', label: 'Eclipse project' }
  ] };
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.projectModelDialog', request);
  await flush();
  const dialog = descendants(workbench.root).find(item => item.className === 'rb-project-model-dialog');
  assert.ok(dialog);
  assert.equal(dialog.attributes.get('aria-label'), 'Open or Import Project');
  const all = descendants(dialog);
  assert.ok(all.some(item => item.textContent === "Found 2 project configurations in 'mixed-app':"));
  assert.ok(all.some(item => item.textContent === 'Open as:'));
  const radios = all.filter(item => item.tag === 'input' && item.type === 'radio');
  assert.equal(radios.length, 2);
  assert.deepEqual(radios.map(item => item.value), ['pom.xml', '.project']);
  assert.equal(radios[0].checked, true);
  assert.ok(all.some(item => item.textContent === 'Maven project'));
  assert.ok(all.some(item => item.textContent === 'Eclipse project'));
  radios[1].checked = true;
  radios[1].listeners.get('change')();
  assert.equal(radios[0].checked, false);
  all.find(item => item.textContent === 'OK').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)),
    { status: 'selected', file: '.project', model: 'eclipse' });
  assert.equal(descendants(workbench.root).includes(dialog), false);

  const cancelled = workbench.commands.executeCommand('rocketbrain.desktop.projectModelDialog', request);
  await flush();
  const second = descendants(workbench.root).find(item => item.className === 'rb-project-model-dialog');
  descendants(second).find(item => item.textContent === 'Cancel').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await cancelled)), { status: 'cancelled' });
});

test('Maven and Gradle first-import settings keep Back, Cancel, and selected values distinct', async () => {
  const workbench = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.className === 'rb-project-model-dialog');
  const field = name => descendants(dialog()).find(item => item.attributes.get('aria-label') === name);
  const button = label => descendants(dialog()).find(item => item.tag === 'button' && item.textContent === label);
  const gradle = { path: 'C:\\Projects\\service', model: 'gradle', distribution: 'wrapper',
    gradleHome: '', javaHome: '' };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', gradle);
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Gradle Settings');
  assert.equal(field('Gradle home').disabled, true);
  field('Distribution').value = 'local'; field('Distribution').listeners.get('change')();
  assert.equal(field('Gradle home').disabled, false);
  field('Gradle home').value = 'C:\\Gradle\\gradle-8.14';
  field('Gradle JVM').value = 'C:\\JDK\\jdk-21';
  button('Back').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'back' });
  pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', gradle);
  await flush();
  button('Cancel').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'cancelled' });
  pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', gradle);
  await flush();
  field('Gradle user home').value = 'C:\\Gradle\\cache';
  button('Continue').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), {
    status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '',
    userHome: 'C:\\Gradle\\cache'
  });
  const maven = { path: 'C:\\Projects\\service', model: 'maven', userSettings: '' };
  pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', maven);
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Maven Settings');
  field('User settings file').value = 'C:\\Config\\settings.xml';
  button('Continue').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)),
    { status: 'continue', userSettings: 'C:\\Config\\settings.xml', localRepository: '' });
  assert.equal(dialog(), undefined);
});

test('Build Tools settings stages Maven preference and Gradle distribution at their expected routes', async () => {
  const mavenToggle = 'rocketbrain.java.maven.showSettingsDialogForNewProjects';
  const runnerJre = 'rocketbrain.java.mavenRunnerJavaHome';
  const gradleDistribution = 'rocketbrain.java.gradleDistribution';
  const gradleUserHome = 'rocketbrain.java.gradleUserHome';
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [mavenToggle, runnerJre, gradleDistribution, gradleUserHome] }),
    inspect: key => ({ defaultValue: key === mavenToggle ? false :
      key === gradleDistribution ? 'wrapper' : '',
      userValue: undefined, workspaceValue: undefined }),
    async updateValue(key, value, target) { writes.push([key, value, target]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'build-tools-maven' });
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog);
  assert.ok(all().some(item => item.attributes.get('aria-label') === 'Build, Execution, Deployment > Build Tools > Maven'));
  const toggle = all().find(item => item.attributes.get('aria-label') === 'Show settings dialog for new Maven projects');
  toggle.checked = true; toggle.listeners.get('change')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[mavenToggle, true, 2]]);
  all().find(item => item.attributes.get('aria-label') === 'Build, Execution, Deployment > Build Tools > Gradle').click();
  const select = all().find(item => item.attributes.get('aria-label') === 'Distribution');
  select.value = 'local'; select.listeners.get('change')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes.at(-1), [gradleDistribution, 'local', 2]);
  const userHome = all().find(item => item.attributes.get('aria-label') === 'Gradle user home');
  userHome.value = 'C:\\Gradle\\cache'; userHome.listeners.get('input')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes.at(-1), [gradleUserHome, 'C:\\Gradle\\cache', 2]);
  // Maven folds its own rows; its arrow unfolds them.
  all().find(item => item.attributes.get('aria-label') === 'Build, Execution, Deployment > Build Tools > Maven').children[0]
    .listeners.get('click')({ stopPropagation() {}, preventDefault() {} });
  all().find(item => item.attributes.get('aria-label') ===
    'Build, Execution, Deployment > Build Tools > Maven > Runner').click();
  const jre = all().find(item => item.attributes.get('aria-label') === 'JRE');
  jre.value = 'C:\\JDK\\maven-runner'; jre.listeners.get('input')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes.at(-1), [runnerJre, 'C:\\JDK\\maven-runner', 2]);
});

test('Settings for New Projects keeps a separate application scope for later Java projects', async () => {
  const prefix = 'rocketbrain.java.newProject.';
  const defaults = new Map([
    ['defaultParent', ''], ['defaultBuildSystem', 'intellij'], ['defaultGradleDsl', 'kotlin'],
    ['defaultGroupId', 'org.example'], ['defaultCreateGitRepository', false], ['defaultAddSampleCode', true],
  ]);
  const stored = new Map();
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()].map(key => prefix + key) }),
    inspect: key => ({ defaultValue: defaults.get(key.slice(prefix.length)), userValue: stored.get(key),
      workspaceValue: undefined }),
    async updateValue(key, value, target) {
      writes.push([key, value, target]); stored.set(key, value);
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const field = label => all().find(item => item.attributes.get('aria-label') === label);
  const button = label => all().find(item => item.tag === 'button' && item.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsForNewProjects');
  assert.equal(dialog().attributes.get('aria-label'), 'Settings for New Projects');
  assert.equal(all().some(item => item.textContent === 'New projects'), false, 'the dialog title names new projects');
  assert.equal(field('Settings scope'), undefined, 'new-project defaults cannot target the opened project');
  assert.equal(field('Show settings dialog for new Maven projects'), undefined,
    'the new-project route no longer opens the Maven page');
  field('Build system').value = 'gradle'; field('Build system').listeners.get('change')();
  button('Cancel').click();
  assert.equal(writes.length, 0);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsForNewProjects');
  assert.equal(field('Build system').value, 'intellij', 'Cancel discards the pending default');
  field('Default project directory').value = 'relative/folder';
  field('Default project directory').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(writes.length, 0, 'a relative default directory cannot be silently ignored by the wizard');
  field('Default project directory').value = 'C:\\NewProjects';
  field('Default project directory').listeners.get('input')();
  field('Build system').value = 'gradle'; field('Build system').listeners.get('change')();
  field('Gradle DSL').value = 'groovy'; field('Gradle DSL').listeners.get('change')();
  field('GroupId').value = 'com.example'; field('GroupId').listeners.get('input')();
  field('Create Git repository').checked = true; field('Create Git repository').listeners.get('change')();
  field('Add sample code').checked = false; field('Add sample code').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.equal(writes.length, 6);
  assert.ok(writes.every(([, , target]) => target === 2), 'future defaults persist at application scope');
  assert.equal(field('Build system').value, 'gradle', 'Apply persists values while keeping the dialog open');
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsForNewProjects');
  assert.equal(field('Build system').value, 'gradle', 'a new Settings dialog reads persisted defaults');
  assert.equal(field('Default project directory').value, 'C:\\NewProjects');
  button('Cancel').click();
});

test('Open Project trust dialog keeps cancel free of trust changes and supports Safe Mode', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    trustService: {
      async setUrisTrust(uris, trusted) { calls.push([uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { return { uri, trusted: false }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-one' });
  await flush();
  let dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === "Don't Open").click();
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(calls, []);

  pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-two' });
  await flush();
  dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === 'Preview in Safe Mode').click();
  assert.equal((await pending).status, 'safe-mode');
  assert.deepEqual(calls, [['C:\\Projects\\maven-two', false]]);
});

test('DataGrip Connect trust dialog uses connection wording and requires effective trust', async () => {
  let trusted = false;
  const calls = [];
  const workbench = createWorkbench('datagrip', false, 0, [], {
    trustService: {
      async setUrisTrust(uris, value) { calls.push([uris[0].fsPath, value]); trusted = value; },
      async getUriTrustInfo(uri) { return { uri, trusted }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const path = 'C:\\Projects\\database-app';
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path, purpose: 'database' });
  await flush();
  let dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  assert.equal(dialog.attributes.get('aria-label'), "Trust Project 'database-app' to Connect?");
  assert.ok(descendants(dialog).some(item => String(item.textContent || '').includes('startup scripts')));
  assert.ok(descendants(dialog).some(item => item.textContent === 'Stay in Safe Mode'));
  descendants(dialog).find(item => item.textContent === 'Cancel').click();
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(calls, []);

  pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path, purpose: 'database' });
  await flush();
  dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === 'Trust Project').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'trusted', path });
  assert.deepEqual(calls, [[path, true]]);
});

test('DataGrip clone verifies an already reviewed trust choice without a second dialog', async () => {
  const workbench = createWorkbench('datagrip', false, 0, [], {
    trustService: {
      async setUrisTrust() { throw Error('verification must not change trust'); },
      async getUriTrustInfo(uri) { return { uri, trusted: uri.fsPath.endsWith('trusted') }; },
    },
  });
  const safe = await workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\preview', verifyOnly: true });
  const trusted = await workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\trusted', verifyOnly: true });
  assert.deepEqual(JSON.parse(JSON.stringify(safe)), { status: 'safe-mode', path: 'C:\\Projects\\preview' });
  assert.deepEqual(JSON.parse(JSON.stringify(trusted)), { status: 'trusted', path: 'C:\\Projects\\trusted' });
  assert.equal(workbench.root.querySelector('.rb-project-trust-dialog'), undefined);
});

test('Open Project trust dialog keeps the project closed if a parent remains trusted in Safe Mode', async () => {
  let checks = 0;
  const workbench = createWorkbench('intellij', false, 0, [], {
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: ++checks > 1 }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-three' });
  await flush();
  const dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === 'Preview in Safe Mode').click();
  await flush();
  assert.ok(descendants(dialog).some(item =>
    String(item.textContent || '').includes('Safe Mode is unavailable')));
  descendants(dialog).find(item => item.textContent === "Don't Open").click();
  assert.equal((await pending).status, 'cancelled');
});

test('Clone Safe Mode refuses to open when parent trust keeps the cloned folder trusted', async () => {
  const trustEvents = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
      'rocketbrain.openClonedProject': () => ({ status: 'opening' }),
    },
    trustService: {
      async setUrisTrust(uris, trusted) { trustEvents.push(['set', uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { trustEvents.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const { dialog, action, descendants } = await completeSyntheticClone(workbench);
  action('Preview in Safe Mode').click();
  await flush();
  assert.deepEqual(trustEvents, [['set', 'C:\\Projects\\sample', false], ['check', 'C:\\Projects\\sample']]);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.openClonedProject'), false);
  const message = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(message.textContent, /Safe Mode is unavailable/);
});

test('Clone passes Safe Mode to project opening only after effective untrusted status', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
      'rocketbrain.openClonedProject': () => ({ status: 'opening' }),
    },
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: false }; },
    },
  });
  const { action } = await completeSyntheticClone(workbench);
  action('Preview in Safe Mode').click();
  await flush();
  const opened = workbench.events.find(event => event[1] === 'rocketbrain.openClonedProject');
  assert.ok(opened);
  assert.equal(opened[2].safeMode, true);
});

test('Home stays hidden in Database mode and when a projectless editor is open', async () => {
  const database = createWorkbench('datagrip', false, 0);
  assert.equal(database.homeSidebar.hidden, true);
  assert.equal(database.homeEditor.hidden, true);
  assert.equal(database.databaseHomeEditor.hidden, false);
  const actions = database.databaseHomeEditor.querySelector('.rb-database-home-actions').children;
  assert.deepEqual(actions.map(action => action.attributes.get('aria-label')),
    ['New Agent Session', 'New Data Source', 'Online Help']);
  assert.equal(actions[0].disabled, true);
  assert.equal(actions[2].disabled, true);
  const newDataSource = actions[1];
  assert.equal(newDataSource.attributes.get('aria-label'), 'New Data Source');
  assert.equal(newDataSource.disabled, false);
  assert.equal(database.databaseHomeEditor.querySelector('.rb-database-home-tour').children[0].textContent,
    'Take a Quick Tour');
  assert.deepEqual(database.databaseHomeEditor.querySelector('.rb-database-home-footer').children
    .map(action => action.attributes.get('aria-label')), ['Plugins', 'Theme', 'Keymap']);
  const file = createWorkbench('intellij', false, 0, [], { activeEditor: { resource: { scheme: 'file' } } });
  assert.equal(file.homeSidebar.hidden, true);
  assert.equal(file.homeEditor.hidden, true);
  assert.equal(file.databaseHomeEditor.hidden, true);
});

test('Database Home keeps its observed center and footer entries connected to settings and theme', async () => {
  const plugins = createWorkbench('datagrip', false, 0);
  const footer = plugins.databaseHomeEditor.querySelector('.rb-database-home-footer').children;
  assert.equal(footer[1].disabled, false);
  assert.equal(plugins.databaseHomeEditor.querySelector('.rb-database-home-tour').children[2].disabled, true);
  footer[0].click(); await flush();
  assert.ok(plugins.events.some(event => event[1] === 'rocketbrain.desktop.settingsDialog' &&
    event[2]?.page === 'plugins'));
  assert.ok(plugins.root.querySelector('.rb-settings-backdrop'));

  const theme = createWorkbench('datagrip', false, 0);
  theme.databaseHomeEditor.querySelector('.rb-database-home-footer').children[1].click(); await flush();
  assert.ok(theme.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.selectTheme'));

  const keymap = createWorkbench('datagrip', false, 0);
  keymap.databaseHomeEditor.querySelector('.rb-database-home-footer').children[2].click(); await flush();
  assert.ok(keymap.events.some(event => event[1] === 'rocketbrain.desktop.settingsDialog' &&
    event[2]?.page === 'keymap'));
  assert.ok(keymap.root.querySelector('.rb-settings-backdrop'));
});

test('File Data Sources and the Windows settings chord route to the central dialog', async () => {
  let session;
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager);
      return { sessionId: 'file-route-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const menuRows = id => workbench.menus.filter(row => (row.id?.id ?? row.id) === id);
  assert.ok(menuRows('RocketbrainFileNewMenu').some(row =>
    row.item.command?.id === 'rocketbrain.desktop.newDataSourceDialog'));
  assert.ok(menuRows('file').some(row => row.item.command?.id === 'rocketbrain.desktop.dataSourcesDialog'));
  const key = require('../package.json').contributes.keybindings.find(binding =>
    binding.command === 'rocketbrain.desktop.dataSourcesDialog');
  assert.equal(key.key, 'ctrl+alt+shift+s');
  assert.match(key.when, /rocketbrain\.workspaceMode == datagrip/);
  assert.match(key.when, /!\(listFocus && \(focusedView == rocketbrain\.databases \|\| focusedView == rocketbrain\.connections\) && rocketbrain\.connections\.sourceSelected\)/);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.connections.dialogOpen'));
  const close = dataSourcesBackdrop(workbench)
    .children[0].children[0].children[1];
  close.click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.connections.dialogOpen' &&
    event[2]?.startAdd === true));
});

test('DataGrip Paste Data Source opens a review draft in Data Sources and Drivers', async () => {
  let session;
  const saved = [];
  const manager = { list: () => saved, async test() {},
    async save() { assert.fail('Opening review must not save.'); }, async remove() {} };
  const copied = parseDataSourceSnippet('<data-source source="LOCAL" name="Orders" ' +
    'uuid="00000000-0000-4000-8000-000000000143"><driver-ref>mysql.8</driver-ref>' +
    '<jdbc-url>jdbc:mysql://localhost:3306/orders</jdbc-url><user-name>dev</user-name></data-source>');
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      assert.equal(options.importFromClipboard, true);
      session = createDataSourceDialogSession(manager, { clipboardProfile: copied });
      return { sessionId: 'clipboard-review', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.importDataSourceFromClipboard');
  const backdrop = dataSourcesBackdrop(workbench);
  assert.ok(backdrop);
  const pane = backdrop.children[0].querySelector('.rb-datasources-body').querySelector('.rb-datasources-settings-pane');
  const content = pane.querySelector('.rb-datasources-content');
  assert.match(content.children.map(child => child.textContent).join(' '), /Review the imported connection settings/);
  assert.equal(session.snapshot().selected.profile.name, 'Orders');
  assert.equal(saved.length, 0);
  backdrop.children[0].children[0].children[1].click();
  await flush();
  assert.equal(saved.length, 0);
});

test('Invalidate Caches dialog keeps Cancel, Just Restart, and current-project Java cache review separate', async () => {
  const calls = [];
  let invalidation = { status: 'failed', message: 'Temporary review failure' };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.recovery.invalidateAndRestart': () => { calls.push('invalidate'); return invalidation; },
    'rocketbrain.recovery.justRestart': () => { calls.push('restart'); return { status: 'scheduled' }; }
  } });
  const fileItems = workbench.menus.filter(row => (row.id?.id ?? row.id) === 'file');
  assert.ok(fileItems.some(row => row.item.submenu?.id === 'RocketbrainCacheRecoveryMenu'));
  assert.ok(fileItems.some(row => row.item.command?.id === 'rocketbrain.recovery.invalidateCaches'));
  assert.ok(workbench.menus.some(row => (row.id?.id ?? row.id) === 'RocketbrainCacheRecoveryMenu' &&
    row.item.command?.id === 'rocketbrain.recovery.repairIde'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-cache-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(descendants(dialog()).filter(child => child.tag === 'input' && child.disabled).length, 3);
  assert.notEqual(button('Invalidate and Restart').disabled, true);
  assert.equal(button('Rebuild Java Index and Restart'), undefined);
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('only this project’s main Rocketbrain Java index')));
  button('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Invalidate and Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate']);
  assert.ok(dialog(), 'failed review keeps the dialog open and reports its status');
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('Temporary review failure')));
  button('Just Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate', 'restart']);
  assert.equal(dialog(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  invalidation = { status: 'scheduled' };
  button('Invalidate and Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate', 'restart', 'invalidate']);
  assert.equal(dialog(), undefined);
});

test('Invalidate Caches restart failure leaves the dialog and recovery choices available', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.recovery.justRestart': () => { throw Error('mock restart failure'); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-cache-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Just Restart').click(); await flush();
  assert.ok(dialog());
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('mock restart failure')));
  assert.notEqual(button('Invalidate and Restart').disabled, true);
  button('Cancel').click();
  assert.equal(dialog(), undefined);
});

test('DataGrip File menu opens a scoped cache dialog and restart keeps cancellation separate', async () => {
  const calls = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.projectAnalysis.invalidateAndRestart': () => {
      calls.push('invalidate'); return { status: 'scheduled' };
    },
    'workbench.action.reloadWindow': () => { calls.push('restart'); }
  } });
  const fileItems = workbench.menus.filter(row => (row.id?.id ?? row.id) === 'file');
  assert.ok(fileItems.some(row => row.item.command?.id === 'rocketbrain.desktop.invalidateCachesDialog'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-cache-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('SQL source analysis')));
  button('Cancel').click();
  assert.deepEqual(calls, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Invalidate and Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate']);
  assert.equal(dialog(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Just Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate', 'restart']);
  assert.equal(dialog(), undefined);
});

test('Java project analysis status opens Processes and updates only safe phase labels', async t => {
  let snapshot = { phase: 'scanning', active: true, percent: 35,
    label: 'secret-token C:\\private\\Source.java' };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.projectAnalysis.snapshot': () => snapshot,
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-processes-backdrop')?.children[0];
  const find = className => descendants(dialog()).find(child => child.className.split(/\s+/).includes(className));
  t.after(() => {
    if (dialog()) descendants(dialog()).find(child => child.tag === 'button' && child.textContent === 'Close')?.click();
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.projectAnalysisDialog');
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Processes');
  assert.equal(find('rb-processes-task').textContent, 'Scanning files · 35%');
  assert.equal(find('rb-processes-progress').attributes.get('aria-valuenow'), '35');
  assert.equal(find('rb-processes-pause').hidden, true);
  assert.doesNotMatch(descendants(dialog()).map(child => child.textContent || '').join(' '),
    /secret-token|private/);
  snapshot = { phase: 'analyzing', active: true, percent: 70 };
  await new Promise(resolve => setTimeout(resolve, 760));
  assert.equal(find('rb-processes-task').textContent, 'Analyzing project to enable smart features · 70%');
  assert.equal(find('rb-processes-pause').disabled, true);
  snapshot = { phase: 'ready', active: false, percent: null };
  await new Promise(resolve => setTimeout(resolve, 760));
  assert.equal(find('rb-processes-task').textContent, 'No background processes');
  assert.equal(find('rb-processes-progress').hidden, true);
  const close = descendants(dialog()).find(child => child.tag === 'button' && child.textContent === 'Close');
  close.click();
  assert.equal(dialog(), undefined);
});

test('DataGrip Processes exposes real SQL analysis pause and resume without showing source paths', async t => {
  let snapshot = { phase: 'analyzing', active: true, percent: 40,
    canPause: true, canResume: false, privatePath: 'C:\\private\\token.sql' };
  const actions = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.projectAnalysis.snapshot': () => snapshot,
    'rocketbrain.db.projectAnalysis.pause': () => {
      actions.push('pause'); snapshot = { phase: 'paused', active: true, percent: 40,
        canPause: false, canResume: true }; return true;
    },
    'rocketbrain.db.projectAnalysis.resume': () => {
      actions.push('resume'); snapshot = { phase: 'analyzing', active: true, percent: 40,
        canPause: true, canResume: false }; return true;
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-processes-backdrop')?.children[0];
  const button = text => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === text);
  t.after(() => { if (dialog()) button('Close')?.click(); });
  await workbench.commands.executeCommand('rocketbrain.desktop.projectAnalysisDialog');
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Processes');
  assert.equal(button('Pause').disabled, false);
  assert.ok(descendants(dialog()).some(child => child.textContent ===
    'Analyzing project to enable smart features · 40%'));
  button('Pause').click(); await flush();
  assert.deepEqual(actions, ['pause']);
  assert.equal(button('Resume').disabled, false);
  button('Resume').click(); await flush();
  assert.deepEqual(actions, ['pause', 'resume']);
  assert.equal(button('Pause').disabled, false);
  assert.doesNotMatch(descendants(dialog()).map(child => child.textContent || '').join(' '), /private|token\.sql/);
  button('Close').click();
  assert.equal(dialog(), undefined);
});

test('Data Sources offers separate PostgreSQL and SQLite setup without discarding pending drafts', async () => {
  const calls = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine });
      return { sessionId: 'provider-handoff-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.addDriver'(kind) { calls.push(['jdbc', kind]); },
    'rocketbrain.sqlite.open'() { calls.push(['sqlite']); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  assert.equal(button('PostgreSQL').disabled, false);
  button('PostgreSQL').click(); await flush();
  assert.ok(button('Open PostgreSQL setup'));
  assert.equal(button('Test Connection').disabled, true);
  button('Open PostgreSQL setup').click(); await flush(); await flush();
  assert.deepEqual(calls, [['jdbc', 'PostgreSQL']]);
  assert.equal(dialog(), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('SQLite').click(); await flush();
  button('Open SQLite setup').click(); await flush(); await flush();
  assert.deepEqual(calls, [['jdbc', 'PostgreSQL'], ['sqlite']]);
  assert.equal(dialog(), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('MySQL').click(); await flush();
  descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Add data source').click();
  await flush();
  button('SQLite').click(); await flush();
  button('Open SQLite setup').click(); await flush(); await flush();
  assert.equal(dialog() !== undefined, true);
  assert.equal(calls.length, 2);
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('Apply or cancel pending')));
  button('Cancel').click(); await flush();
});

test('SQLite central dialog chooses an existing file, tests without saving, and discards or applies', async () => {
  const file = 'C:\\owned\\fixture.sqlite';
  const saved = new Map();
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const sqlite = { list: () => [...saved.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile }) { assert.equal(profile.file, file);
      return { database: 'main', serverVersion: '3.46.1' }; },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile),
      revision: String(saved.size + 1), engine: 'sqlite', hasSavedPassword: false };
      saved.set(row.id, row); return row; }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine,
        selectedId: options?.selectedId, sqliteAdapter: sqlite });
      return { sessionId: 'sqlite-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.sqlitePickFile'() { return file; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('SQLite').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'sqlite');
  assert.equal(input('Driver').value, 'SQLite');
  assert.equal(input('Host'), undefined);
  assert.equal(input('File').value, '');
  assert.equal(button('URL only').disabled, true);
  button('Choose File…').click(); await flush(); await flush();
  assert.equal(input('File').value, file);
  assert.equal(input('URL').value, 'jdbc:sqlite:' + file);
  button('Cancel').click(); await flush();
  assert.equal(saved.size, 0);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('SQLite').click(); await flush();
  button('Choose File…').click(); await flush(); await flush();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(saved.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(saved.size, 1);
  assert.equal(input('File').value, file);
  button('Close').click(); await flush();
});

test('DuckDB central dialog saves a CLI file source and opens its query after closing the modal', async () => {
  const client = 'C:\\tools\\duckdb.exe', file = 'C:\\owned\\fixture.duckdb';
  const saved = new Map(), opened = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const adapter = { list: () => [...saved.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile }) { assert.equal(profile.client, client); assert.equal(profile.file, file);
      return { database: 'fixture', serverVersion: '1.5.6' }; },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile),
      revision: 'revision-1', engine: 'duckdb', hasSavedPassword: false };
      saved.set(row.id, row); return row; }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, duckDbAdapter: adapter });
      return { sessionId: 'duckdb-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.duckDbPickClient'() { return client; },
    'rocketbrain.connections.duckDbPickFile'() { return file; },
    'rocketbrain.duckdb.openSavedQuery'(target) { opened.push(target); return 'duckdb-editor'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('DuckDB').click(); await flush();
  assert.equal(input('Driver').value, 'DuckDB');
  assert.equal(button('Open Read-Only Query').disabled, true);
  button('Choose CLI…').click(); await flush(); await flush();
  button('Choose File…').click(); await flush(); await flush();
  assert.equal(input('DuckDB CLI').value, client);
  assert.equal(input('File').value, file);
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  button('Apply').click(); await flush(); await flush();
  assert.equal(saved.size, 1);
  assert.equal(button('Open Read-Only Query').disabled, false);
  button('Open Read-Only Query').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].profileId, [...saved.keys()][0]);
  assert.equal(opened[0].revision, 'revision-1');
});

test('DuckDB central dialog switches between file, memory and local URL fields', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const adapter = { list: () => [], normalize: value => value,
    async test({ profile }) { return { database: profile.connectionType, serverVersion: '1.5.6' }; } };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, duckDbAdapter: adapter });
      return { sessionId: 'duckdb-mode-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('DuckDB').click(); await flush();
  assert.equal(input('File').value, '');
  assert.equal(button('default').attributes.get('aria-pressed'), 'true');
  button('In-memory').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'in-memory');
  assert.equal(input('File'), undefined);
  assert.equal(input('URL'), undefined);
  assert.equal(button('In-memory').attributes.get('aria-pressed'), 'true');
  button('URL only').click(); await flush(); await flush();
  assert.equal(input('URL').value, 'jdbc:duckdb:');
  assert.equal(input('File'), undefined);
  input('URL').value = 'jdbc:duckdb:C:\\owned\\fixture.duckdb';
  input('URL').listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.database, 'url-only');
  button('default').click(); await flush(); await flush();
  assert.equal(input('File').value, '');
  assert.equal(input('URL'), undefined);
  button('Cancel').click(); await flush();
});

test('PostgreSQL with a JDBC adapter stays in Data Sources and exposes driver selection in Advanced', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map();
  const jdbc = { list: () => [...stored.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile, password }) { assert.equal(password, 'temporary');
      return { database: profile.database, serverVersion: '17.0' }; },
    async save({ profile, password, rememberPassword }) {
      assert.equal(password, 'temporary'); assert.equal(rememberPassword, true);
      const row = { id: profile.id, profile: structuredClone(profile),
      revision: 1, engine: 'postgresql', hasSavedPassword: true };
      stored.set(row.id, row); return row; }, async remove() {} };
  let session, legacyOpened = false;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, jdbcAdapter: jdbc });
      return { sessionId: 'postgres-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.dialogPickDriverJar'() { return 'C:\\drivers\\postgresql.jar'; },
    'rocketbrain.jdbc.addDriver'() { legacyOpened = true; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('PostgreSQL').click(); await flush();
  assert.ok(dialog());
  assert.equal(legacyOpened, false);
  assert.equal(session.snapshot().selected.engine, 'postgresql');
  assert.equal(session.snapshot().selected.profile.port, 5432);
  const body = dialog().querySelector('.rb-datasources-body');
  assert.deepEqual(body.children.map(child => child.className),
    ['rb-datasources-rail', 'rb-datasources-sidebar', 'rb-datasources-settings-pane']);
  assert.deepEqual(body.children[2].children.map(child => child.className),
    ['rb-datasources-content', 'rb-datasources-test-action']);
  assert.equal(body.children[1].children.at(-1).className, 'rb-datasources-problems');
  assert.equal(input('Name').parentElement.classList.contains('rb-datasources-top-name'), true);
  assert.equal(input('Color').disabled, true);
  assert.equal(button('Add comment').disabled, true);
  assert.equal(button('Save as Template').disabled, true);
  assert.equal(input('Driver').disabled, true);
  assert.equal(input('Authentication').disabled, true);
  assert.equal(input('Save password').disabled, undefined);
  assert.deepEqual(input('Save password').children.map(child => child.attributes.get('value')),
    ['never', 'forSession', 'untilRestart', 'forever']);
  assert.equal(input('Save password').children.every(child => child.disabled === false), true);
  assert.equal(input('URL').readOnly, true);
  assert.equal(button('Test Connection').parentElement.className, 'rb-datasources-test-action');
  assert.deepEqual(descendants(dialog()).find(child => child.className === 'rb-clone-actions').children.map(child => child.textContent),
    ['OK', 'Cancel', 'Apply']);
  assert.equal(button('Test Connection').disabled, false);
  button('URL only').click(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'url-only');
  assert.equal(input('URL').readOnly, false);
  assert.equal(input('Host').disabled, true);
  assert.equal(input('Port').disabled, true);
  assert.equal(input('Database').disabled, true);
  input('URL').value = 'jdbc:postgresql://127.0.0.1:5432/reports';
  input('URL').listeners.get('input')();
  button('default').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'default');
  assert.equal(session.snapshot().selected.profile.database, 'reports');
  assert.equal(input('URL').readOnly, true);
  button('Advanced').click(); await flush();
  assert.ok(descendants(dialog()).some(child => child.attributes.get('aria-label') === 'Driver JAR'));
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.jar, 'C:\\drivers\\postgresql.jar');
  button('General').click(); await flush();
  input('User').value = 'reader'; input('User').listeners.get('input')();
  input('Password').value = 'temporary'; input('Password').listeners.get('input')();
  input('Save password').value = 'forever'; input('Save password').listeners.get('change')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(session.snapshot().selected.hasSavedPassword, true);
  assert.equal(JSON.stringify([...stored.values()]).includes('temporary'), false);
  assert.equal(button('Apply').disabled, true);
  button('Close').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('SQL Server Default dialog places host, authentication, database and local JAR in the central flow', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map();
  const sqlServer = { list: () => [...stored.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile, password }) {
      assert.equal(profile.host, 'db.example.org');
      assert.equal(profile.instance, 'SQLEXPRESS');
      assert.equal(password, 'one-time');
      return { database: profile.database, serverVersion: '16.0' };
    },
    async save({ profile, rememberPassword }) {
      assert.equal(rememberPassword, false);
      const row = { id: profile.id, profile: structuredClone(profile),
        revision: 'revision-1', engine: 'sqlserver', hasSavedPassword: false };
      stored.set(row.id, row); return row;
    }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, sqlServerAdapter: sqlServer });
      return { sessionId: 'sqlserver-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'apply' || request.action === 'ok') {
        assert.equal(Object.keys(request.credentialsById).length, 1);
        assert.equal(request.credentialsById[session.snapshot().selectedId].password, 'one-time');
      }
      return session.dispatch(request);
    },
    'rocketbrain.connections.sqlServerPickDriverJar'() { return 'C:\\drivers\\mssql-jdbc.jar'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('Microsoft SQL Server').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'sqlserver');
  assert.equal(input('Driver').value, 'Microsoft SQL Server');
  assert.equal(input('Host').value, 'localhost');
  assert.equal(input('Port').value, '1433');
  assert.equal(input('Instance').value, '');
  assert.equal(input('Authentication').value, 'user-password');
  assert.equal(input('Save').value, 'never');
  assert.equal(input('URL').readOnly, true);
  assert.equal(button('URL only').disabled, true);
  button('Advanced').click(); await flush();
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.jar, 'C:\\drivers\\mssql-jdbc.jar');
  button('General').click(); await flush();
  for (const [label, value] of [['Host', 'db.example.org'], ['Instance', 'SQLEXPRESS'],
    ['User', 'reader'], ['Database', 'app'],
    ['Password', 'one-time']]) {
    input(label).value = value; input(label).listeners.get('input')();
  }
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('one-time'), false);
  button('Close').click(); await flush();
});

test('HSQLDB central dialog exposes Local and Remote, tests a server and discards unsaved file changes', async () => {
  const { hsqldbProfile, hsqldbJdbcUrl } = require('../src/db/hsqldb-jdbc-route');
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map(), calls = [];
  const hsqldbAdapter = { list: () => [...stored.values()].map(row => structuredClone(row)),
    normalize: hsqldbProfile,
    async test({ profile, password }) {
      calls.push(['test', hsqldbJdbcUrl(profile), password]);
      return { database: profile.database, serverVersion: '2.7.4' };
    },
    async save({ profile, rememberPassword }) {
      assert.equal(rememberPassword, false);
      const row = { id: profile.id, profile: hsqldbProfile(profile), revision: 'saved',
        engine: 'hsqldb', hasSavedPassword: false };
      stored.set(row.id, row); return row;
    }, async remove() {} };
  let session;
  const jar = require('node:path').resolve('approved-hsqldb.jar');
  const folder = require('node:path').resolve('fixture');
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, hsqldbAdapter });
      return { sessionId: 'hsqldb-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.hsqldbPickDriverJar'() { return jar; },
    'rocketbrain.connections.hsqldbPickDirectory'() { return folder; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('HSQLDB').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'hsqldb');
  assert.equal(input('Driver').value, 'HSQLDB (Remote)');
  assert.equal(input('Port').value, '9001');
  assert.equal(button('URL only').disabled, true);
  assert.equal(input('URL').readOnly, true);
  button('Advanced').click(); await flush();
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.jar, jar);
  button('General').click(); await flush();
  for (const [label, value] of [['Host', '127.0.0.1'], ['Database', 'test'], ['Password', 'transient']]) {
    input(label).value = value; input(label).listeners.get('input')();
  }
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('transient'), false);
  const driver = input('Driver'); driver.value = 'HSQLDB (Local)'; driver.listeners.get('change')();
  await flush(); await flush();
  assert.equal(input('Driver').value, 'HSQLDB (Local)');
  assert.equal(button('In-memory').disabled, true);
  button('Choose directory…').click(); await flush(); await flush();
  assert.equal(input('Path').value, folder);
  button('Cancel').click(); await flush();
  assert.equal([...stored.values()][0].profile.connectionType, 'remote');
  assert.equal(calls[0][1], 'jdbc:hsqldb:hsql://127.0.0.1:9001/test');
});

test('Oracle central dialog switches SID and Service name fields, tests, applies, and cancels drafts', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map(), passwords = [];
  const oracle = { list: () => [...stored.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile, password }) { passwords.push(password);
      assert.equal(profile.connectionType, 'service'); return { database: profile.service, serverVersion: '23' }; },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile),
      revision: 'reviewed', engine: 'oracle', hasSavedPassword: false };
      stored.set(row.id, row); return row; }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, oracleAdapter: oracle });
      return { sessionId: 'oracle-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.oraclePickDriverJar'() { return 'C:\\drivers\\ojdbc.jar'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('Oracle').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'oracle');
  assert.equal(input('SID').value, 'ORCL');
  assert.equal(input('Service'), undefined);
  assert.equal(input('Port').value, '1521');
  assert.equal(button('TNS').disabled, true);
  assert.equal(button('URL only').disabled, true);
  assert.equal(input('Authentication').disabled, true);
  assert.equal(input('URL').readOnly, true);
  button('Service name').click(); await flush();
  assert.equal(input('SID'), undefined);
  input('Service').value = 'app.example.test'; input('Service').listeners.get('input')();
  input('User').value = 'developer'; input('User').listeners.get('input')();
  input('Password').value = 'temporary'; input('Password').listeners.get('input')();
  button('Advanced').click(); await flush();
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(input('Driver JAR').value, 'C:\\drivers\\ojdbc.jar');
  button('General').click(); await flush();
  assert.equal(input('URL').value, 'jdbc:oracle:thin:@//127.0.0.1:1521/app.example.test');
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(passwords, ['temporary']);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('temporary'), false);
  button('Close').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('Oracle').click(); await flush();
  button('Cancel').click(); await flush();
  assert.equal(stored.size, 1);
});

test('All Data Sources preserves observed Complete 31 and Other 23 menu rows', async () => {
  const calls = [];
  const overlay = JSON.parse(fs.readFileSync(path.join(__dirname,
    '../docs/datagrip-provider-menu-overlay-20261203.json'), 'utf8'));
  const observed = overlay.entries;
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const jdbc = { list: () => [], normalize: value => value, async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.homeState'() { return { hasProfiles: false, providers: [
      { id: 'pg', name: 'PostgreSQL', referenceTier: 'complete', available: true },
      { id: 'oracle', name: 'Oracle', referenceTier: 'complete', available: false },
      { id: 'mysql', name: 'MySQL', referenceTier: 'complete', available: true },
      { id: 'athena', name: 'Amazon Athena', referenceTier: 'basic', available: true,
        rocketbrainDialogStatus: 'user-jdbc-entry' },
      { id: 'trino', name: 'Trino', referenceTier: 'basic', available: false }
    ] }; },
    'rocketbrain.connections.dialogOpen'(options) {
      calls.push(options);
      session = createDataSourceDialogSession(manager, { engine: options?.engine, jdbcAdapter: jdbc,
        driverAdapter: { list: () => [], normalize() {}, async test() {}, async save() {} },
        customJdbcAdapter: { list: () => [], normalize() {}, async test() {}, async save() {}, async open() {} } });
      return { sessionId: 'provider-menu-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const backdrop = () => workbench.root.children.find(child => child.className === 'rb-datasources-menu-backdrop');
  const popup = () => backdrop()?.children[0];
  const key = value => popup().listeners.get('keydown')({ key: value, preventDefault() {}, stopPropagation() {} });
  await workbench.commands.executeCommand('rocketbrain.desktop.allDataSourcesMenu');
  assert.equal(popup().attributes.get('aria-label'), 'All Data Sources');
  const complete = popup().children[0].children.slice(1);
  assert.deepEqual(complete.map(item => item.dataset.menuLabel), observed.map(item => item.menuLabel));
  assert.equal(complete.length, 31);
  assert.deepEqual(complete.map(item => item.textContent), observed.map(item => item.menuLabel));
  assert.equal(complete.find(item => item.dataset.menuLabel === 'Oracle').disabled, true);
  assert.equal(complete.find(item => item.dataset.menuLabel === 'Amazon Aurora MySQL').disabled, true,
    'A MySQL adapter alone does not make the Aurora variant available');
  assert.equal(popup().children[1].textContent, 'Other');
  assert.equal(popup().children[1].attributes.get('aria-haspopup'), 'menu');
  assert.equal(popup().children.some(child => child.textContent === 'Basic Support'), false);
  popup().children[1].click();
  assert.equal(backdrop().children[1].attributes.get('aria-label'), 'Other');
  assert.equal(backdrop().children[1].style.width, '174px');
  assert.deepEqual(backdrop().children[1].children[0].children.slice(1).map(item => item.dataset.menuLabel),
    overlay.otherEntries.map(item => item.menuLabel));
  assert.equal(backdrop().children[1].children[0].children.length - 1, 23);
  assert.equal(backdrop().children[1].children[0].children[11].disabled, true,
    'InfluxDB is a menu-only entry until its connection contract is observed');
  backdrop().listeners.get('keydown')({ key: 'ArrowLeft', target: backdrop().children[1],
    preventDefault() {}, stopPropagation() {} });
  assert.equal(backdrop().children.length, 1);
  assert.equal(popup().children[1].attributes.get('aria-expanded'), 'false');
  key('ArrowRight');
  assert.equal(backdrop().children[1].attributes.get('aria-label'), 'Other');
  backdrop().listeners.get('keydown')({ key: 'Escape', target: backdrop().children[1],
    preventDefault() {}, stopPropagation() {} });
  assert.equal(popup().children[1].attributes.get('aria-expanded'), 'false');
  key('Escape');
  assert.equal(popup(), undefined);
  assert.equal(calls.length, 0);
  await workbench.commands.executeCommand('rocketbrain.desktop.allDataSourcesMenu');
  key('ArrowDown'); key('ArrowDown'); key('Enter'); await flush();
  assert.equal(popup(), undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].engine, 'PostgreSQL');
  assert.equal(session.snapshot().selected.engine, 'postgresql');
  const dialog = dataSourcesBackdrop(workbench)?.children[0];
  const cancel = dialog.children[2].children.at(-1).children.find(child => child.textContent === 'Cancel');
  cancel.click(); await flush();
  assert.equal(Boolean(dataSourcesBackdrop(workbench)), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.allDataSourcesMenu');
  popup().children[1].click();
  const athena = backdrop().children[1].children[0].children.find(child => child.dataset.menuLabel === 'Amazon Athena');
  assert.equal(athena.disabled, false);
  assert.equal(athena.attributes.get('title'), 'Set up a local JDBC driver for this Basic provider');
  athena.click(); await flush();
  assert.equal(calls.at(-1).engine, 'Amazon Athena');
  assert.equal(session.snapshot().section, 'Drivers');
  assert.equal(session.snapshot().problem, null);
  dataSourcesBackdrop(workbench).children[0].children[2].children.at(-1).children
    .find(child => child.textContent === 'Cancel').click(); await flush();
});

test('Data Sources and Drivers opens a separate window and discards drafts on both close paths', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session, cancelled = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], { auxiliaryContainerClass: 'auxiliary-window', externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine });
      return { sessionId: 'separate-dialog-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'cancel') cancelled++;
      return session.dispatch(request);
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  const first = workbench.auxiliaryWindows[0];
  assert.deepEqual([first.options.bounds.width, first.options.bounds.height], [996, 757]);
  assert.equal(first.options.frameless, true);
  assert.equal(first.options.nativeTitlebar, false);
  assert.equal(first.container.classList.contains('monaco-workbench'), true,
    'the auxiliary host starts without workbench classes and receives the CSS scope');
  assert.equal(first.container.classList.contains('rb-workbench'), true);
  const dialogStyle = first.container.children.find(child => child.tag === 'style' &&
    child.className === 'rb-workbench-style');
  assert.ok(dialogStyle?.textContent.includes('.monaco-workbench.rb-workbench .rb-datasources-dialog {'),
    'the auxiliary document contains the scoped dialog rules');
  assert.ok(dataSourcesBackdrop(workbench)?.querySelector('.rb-datasources-dialog'));
  assert.ok(workbench.root.querySelector('.rb-datasources-main-blocker'));
  assert.equal(workbench.root.inert, true);
  dataSourcesBackdrop(workbench).children[0].children[0].children[1].click();
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.equal(workbench.root.querySelector('.rb-datasources-main-blocker'), undefined);
  assert.notEqual(workbench.root.inert, true);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  workbench.auxiliaryWindows[1].closeByUser();
  await flush();
  assert.equal(cancelled, 2);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.notEqual(workbench.root.inert, true);
});

test('Data Sources OK closes its auxiliary window before opening an automatic query console', async () => {
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Owned source',
    provider: 'mysql', group: '', color: 'none', host: '127.0.0.1', port: 3306,
    user: 'dev', database: 'app', tls: { mode: 'disabled' }, ssh: null };
  const manager = { list: () => [{ id: profile.id, profile, revision: 1,
    hasSavedPassword: true }], async test() {}, async save() {}, async remove() {} };
  const opened = [], actions = [];
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { selectedId: profile.id });
      return { sessionId: 'auto-console-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      actions.push(request.action);
      if (request.action === 'ok') return { closed: true, applied: true,
        autoConsoleProfileIds: [profile.id] };
      return session.dispatch(request);
    },
    'rocketbrain.db.files.newConsole'(target) {
      opened.push({ target, backdrop: dataSourcesBackdrop(workbench),
        inert: workbench.root.inert });
      return new Promise(() => {}); // An editor opening can still be pending.
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { selectedId: profile.id });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const ok = descendants(dataSourcesBackdrop(workbench)).find(child =>
    child.tag === 'button' && child.textContent === 'OK');
  assert.ok(ok && !ok.disabled);
  ok.click(); await flush();
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.deepEqual(actions, ['ok']);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].target.profileId, profile.id);
  assert.equal(opened[0].backdrop, undefined);
  assert.notEqual(opened[0].inert, true);
});

test('Data Sources dialog keeps the observed rail order and scopes Back and Forward to source history', async () => {
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Local MySQL',
    provider: 'mysql', group: '', color: 'none', host: '127.0.0.1', port: 3306,
    user: 'dev', database: 'app', tls: { mode: 'disabled' }, ssh: null };
  const manager = { list: () => [{ id: profile.id, profile: structuredClone(profile), revision: 1,
    hasSavedPassword: false }], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { selectedId: profile.id });
      return { sessionId: 'rail-history-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const findClass = name => descendants(dialog()).find(child => child.className.split(/\s+/).includes(name));
  const labelledButton = label => descendants(dialog()).find(child => child.tag === 'button' &&
    child.attributes.get('aria-label') === label);
  const key = (name, { ctrlKey = false, altKey = false, shiftKey = false, target = null } = {}) => {
    let prevented = 0;
    workbench.auxiliaryWindows.at(-1).window.sendKey({ key: name, ctrlKey, altKey,
      shiftKey, target, preventDefault() { prevented++; }, stopPropagation() {} });
    return prevented;
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  assert.deepEqual(findClass('rb-datasources-rail').children.map(child =>
    child.attributes.get('aria-label')),
  ['Data Sources', 'Data Source Templates', 'Clouds', 'Drivers', 'DDL Mappings']);
  labelledButton('Clouds').click(); await flush();
  assert.equal(session.snapshot().section, 'Clouds');
  assert.equal(labelledButton('Add cloud data source').disabled, true);
  assert.match(labelledButton('Add cloud data source').attributes.get('title'), /not yet supported/);
  assert.equal(findClass('rb-datasources-list-empty').textContent, 'No matches found');
  assert.equal(labelledButton('Back').disabled, true);
  labelledButton('DDL Mappings').click(); await flush();
  assert.equal(labelledButton('Add DDL mapping').disabled, true);
  assert.equal(session.snapshot().canBack, false);
  labelledButton('Data Sources').click(); await flush();
  assert.equal(labelledButton('Go to Driver').disabled, false);
  labelledButton('Go to Driver').click(); await flush();
  assert.equal(session.snapshot().section, 'Drivers');
  assert.equal(labelledButton('Back').disabled, false);
  dialog().ownerDocument.activeElement = null; // Rerender removed the clicked button from focus.
  assert.equal(key('ArrowLeft', { ctrlKey: true, altKey: true }), 1); await flush();
  assert.equal(session.snapshot().section, 'Data Sources');
  assert.equal(labelledButton('Forward').disabled, false);
  dialog().ownerDocument.activeElement = null;
  assert.equal(key('ArrowRight', { ctrlKey: true, altKey: true }), 1); await flush();
  assert.equal(session.snapshot().section, 'Drivers');
  labelledButton('Back').click(); await flush();
  assert.equal(session.snapshot().section, 'Data Sources');
  const sourceRow = labelledButton('Local MySQL data source');
  sourceRow.focus();
  assert.equal(key('b', { ctrlKey: true, target: sourceRow }), 1); await flush();
  assert.equal(session.snapshot().section, 'Drivers');
  labelledButton('Back').click(); await flush();
  assert.equal(session.snapshot().section, 'Data Sources');
  dialog().ownerDocument.activeElement = null;
  assert.equal(key('ArrowRight', { ctrlKey: true, altKey: true }), 1); await flush();
  assert.equal(session.snapshot().section, 'Drivers');
  labelledButton('DDL Mappings').click(); await flush();
  assert.equal(session.snapshot().canBack, false);
  assert.equal(labelledButton('Back').disabled, true);
  dialog().ownerDocument.activeElement = null;
  assert.equal(key('Escape'), 1); await flush();
  assert.equal(dialog(), undefined, 'Escape closes the dialog after its contents are rerendered');
  assert.equal(key('ArrowLeft', { ctrlKey: true, altKey: true }), 0,
    'closing the auxiliary dialog removes its capture listener');
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  const nameInput = descendants(dialog()).find(child => child.tag === 'input' &&
    child.attributes.get('aria-label') === 'Name');
  nameInput.focus();
  assert.equal(key('Delete', { target: nameInput }), 0, 'Delete keeps editing the field');
  assert.equal(key('d', { ctrlKey: true, target: nameInput }), 0, 'Ctrl+D keeps the field shortcut');
  assert.equal(session.snapshot().dataSources.length, 1);
  const originalRow = labelledButton('Local MySQL data source');
  originalRow.focus();
  assert.equal(key('d', { ctrlKey: true, target: originalRow }), 1); await flush();
  assert.equal(session.snapshot().dataSources.length, 2);
  const duplicateRow = descendants(dialog()).find(child => child.dataset.sourceId === session.snapshot().selectedId);
  duplicateRow.focus();
  assert.equal(key('Delete', { target: duplicateRow }), 1); await flush();
  assert.equal(session.snapshot().dataSources.length, 1);
  dialog().ownerDocument.activeElement = null;
  assert.equal(key('Insert', { altKey: true }), 1);
  await flush();
  assert.equal(findClass('rb-datasources-sidebar-header').children[0].textContent, 'New Data Source');
  assert.equal(key('Escape'), 1); await flush();
  assert.equal(dialog(), undefined);
});

test('DataGrip Test Connection asks to trust an untrusted project and resumes only after approval', async () => {
  const uri = { scheme: 'file', fsPath: 'C:\\owned\\project', path: 'C:\\owned\\project' };
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Local dev', group: '',
    color: 'none', provider: 'mysql', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }, ssh: null };
  let trusted = false, trustApplies = false, tests = 0, session, workbench;
  const trustScopes = [];
  const workspaceFolders = [{ uri }];
  const manager = {
    list: () => [{ id: profile.id, profile: structuredClone(profile), revision: 1, hasSavedPassword: false }],
    async test({ profile: requested }) { tests++; assert.equal(requested.id, profile.id);
      return { database: requested.database, serverVersion: '8.4' }; },
    async save() { assert.fail('Test Connection must not save a profile.'); },
    async remove() { assert.fail('Test Connection must not remove a profile.'); }
  };
  const trustService = {
    async getUriTrustInfo(requested) { assert.equal(requested, uri); return { uri: requested, trusted }; },
    async setUrisTrust(uris, value) {
      trustScopes.push([uris, value]);
      if (trustApplies) { trusted = value; workbench.updateContext('isWorkspaceTrusted', value); }
    }
  };
  workbench = createWorkbench('datagrip', false, 1, [], {
    workspaceFolders, trustService, externalCommands: {
      'rocketbrain.connections.dialogOpen'(options) {
        session = createDataSourceDialogSession(manager,
          { selectedId: options.selectedId, isTrusted: () => trusted });
        return { sessionId: 'untrusted-connection-session', ...session.snapshot() };
      },
      'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
    }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const backdrop = () => dataSourcesBackdrop(workbench);
  const dialog = () => backdrop()?.children[0];
  const button = (root, label) => descendants(root).find(child => child.tag === 'button' && child.textContent === label);
  const review = () => backdrop()?.querySelector('.rb-datasources-trust-overlay');
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  assert.equal(session.snapshot().restricted, true);
  assert.equal(button(dialog(), 'Test Connection').disabled, false);

  button(dialog(), 'Test Connection').click(); await flush();
  assert.equal(review().children[0].attributes.get('aria-label'), 'Trust Project to Connect');
  assert.equal(tests, 0);
  button(review(), 'Stay in Safe Mode').click(); await flush();
  assert.equal(review(), undefined);
  assert.equal(trusted, false);
  assert.equal(tests, 0);

  button(dialog(), 'Test Connection').click(); await flush();
  workspaceFolders[0] = { uri: { scheme: 'file', fsPath: 'C:\\different', path: 'C:\\different' } };
  button(review(), 'Trust Project').click();
  for (let index = 0; index < 4; index++) await flush();
  assert.match(descendants(review()).map(child => child.textContent || '').join(' '),
    /open project changed/);
  assert.equal(trustScopes.length, 0);
  assert.equal(tests, 0);
  workspaceFolders[0] = { uri };
  button(review(), 'Trust Project').click();
  for (let index = 0; index < 6; index++) await flush();
  assert.ok(review());
  assert.match(descendants(review()).map(child => child.textContent || '').join(' '),
    /Project trust could not be confirmed/);
  assert.equal(tests, 0);
  trustApplies = true;
  button(review(), 'Trust Project').click();
  for (let index = 0; index < 8; index++) await flush();
  assert.equal(review(), undefined);
  assert.deepEqual(trustScopes.map(([uris, value]) => [Array.from(uris, item => item.fsPath), value]),
    [[[uri.fsPath], true], [[uri.fsPath], true]]);
  assert.equal(session.snapshot().restricted, false);
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(tests, 1);
  button(dialog(), 'Cancel').click(); await flush();
});

test('Data Sources and Drivers vetoes native close while a session action is pending', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session, finishTest, cancelled = 0;
  const pendingTest = new Promise(resolve => { finishTest = resolve; });
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { engine: 'MySQL' });
      return { sessionId: 'pending-dialog-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'test') return pendingTest.then(() => session.snapshot());
      if (request.action === 'cancel') cancelled++;
      return session.dispatch(request);
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  const window = workbench.auxiliaryWindows[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const testButton = descendants(dataSourcesBackdrop(workbench)).find(child =>
    child.tag === 'button' && child.textContent === 'Test Connection');
  testButton.click();
  await flush();
  window.closeByUser();
  assert.ok(workbench.events.some(event => event[0] === 'aux-veto'));
  assert.ok(dataSourcesBackdrop(workbench));
  assert.equal(cancelled, 0);
  finishTest();
  await flush();
  window.closeByUser();
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
});

test('Data Sources and Drivers cancels after a forced unload finishes its pending action', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session, finishTest, cancelled = 0;
  const pendingTest = new Promise(resolve => { finishTest = resolve; });
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { engine: 'MySQL' });
      return { sessionId: 'forced-unload-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'test') return pendingTest.then(() => session.snapshot());
      if (request.action === 'cancel') cancelled++;
      return session.dispatch(request);
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  const window = workbench.auxiliaryWindows[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  descendants(dataSourcesBackdrop(workbench)).find(child =>
    child.tag === 'button' && child.textContent === 'Test Connection').click();
  await flush();
  window.dispose();
  assert.equal(cancelled, 0);
  finishTest();
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.notEqual(workbench.root.inert, true);
});

test('Data Sources and Drivers cancels its draft if a separate window cannot open', async () => {
  let cancelled = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], {
    failAuxiliaryOpen: () => true,
    externalCommands: {
      'rocketbrain.connections.dialogOpen': () => ({ sessionId: 'window-open-failed' }),
      'rocketbrain.connections.dialogAction': request => {
        if (request.action === 'cancel') cancelled++;
        return { closed: true };
      },
    }
  });
  await assert.rejects(workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog'),
    /Auxiliary window unavailable/);
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(workbench.auxiliaryWindows.length, 0);
  assert.equal(workbench.root.querySelector('.rb-datasources-main-blocker'), undefined);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
});

test('Data Sources and Drivers keeps provider, settings, problems, and commit controls in one dialog', async () => {
  const stored = new Map(), operations = [];
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test(request) {
      operations.push(['test', request.profile.name]);
      if (request.password === 'wrong') throw Object.assign(Error('Authentication failed.'), { code: 'ER_ACCESS_DENIED_ERROR', sqlState: '28000' });
      return { database: request.profile.database, serverVersion: '8.4' };
    },
    async save(request) {
      operations.push(['save', request.profile.name, request.rememberPassword]);
      const row = { id: request.profile.id, profile: structuredClone(request.profile),
        revision: (stored.get(request.profile.id)?.revision || 0) + 1,
        hasSavedPassword: request.rememberPassword, passwordPolicy: request.passwordPolicy };
      stored.set(row.id, row); return row;
    },
    async remove(request) { operations.push(['remove', request.id]); stored.delete(request.id); }
  };
  let session;
  const externalCommands = {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, selectedId: options?.selectedId });
      return { sessionId: 'desktop-test-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      assert.equal(request.sessionId, 'desktop-test-session');
      return session.dispatch(request);
    }
  };
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  workbench.databaseHomeEditor.querySelector('.rb-database-home-actions').children[1].click();
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Data Sources and Drivers');
  assert.ok(button('Data Sources'));
  assert.ok(button('Drivers'));
  assert.ok(button('Test Connection'));
  assert.ok(button('Apply'));
  assert.ok(button('OK'));
  assert.ok(button('Cancel'));
  assert.equal(descendants(dialog()).filter(child => child.className === 'rb-datasources-list-item').length, 51);
  assert.equal(button('Apply').disabled, true);
  assert.equal(button('Oracle').disabled, true);
  button('Drivers').click(); await flush();
  button('Oracle').click(); await flush();
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('no central dialog connection adapter')), true);
  button('Data Sources').click(); await flush();
  const add = descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Add data source');
  add.click(); await flush();
  button('MySQL').click(); await flush();
  assert.equal(button('General').classList.contains('rb-datasources-selected'), true);
  assert.ok(button('SSH/SSL'));
  assert.equal(input('Driver').value, 'mysql');
  assert.equal(input('Driver').disabled, true);
  assert.equal(input('Name').value, '@localhost');
  assert.equal(input('Host').value, 'localhost');
  assert.equal(input('Port').value, '3306');
  assert.equal(input('Save').value, 'forever');
  assert.equal(input('URL').value, 'jdbc:mysql://localhost:3306');
  assert.equal(button('Add comment').disabled, false);
  button('Add comment').click(); await flush(); await flush();
  assert.equal(input('Add comment'), undefined);
  const mysqlComment = input('Comment'); assert.ok(mysqlComment);
  mysqlComment.value = 'Reporting source'; mysqlComment.listeners.get('input')();
  assert.ok(button('Unix Socket'));
  assert.ok(button('URL only'));
  const authentication = input('Authentication'); authentication.value = 'no-auth';
  authentication.listeners.get('change')(); await flush(); await flush();
  assert.equal(input('Password'), undefined);
  assert.equal(session.snapshot().selected.passwordPolicy, 'never');
  const userPassword = input('Authentication'); userPassword.value = 'user-password';
  userPassword.listeners.get('change')(); await flush(); await flush();
  assert.ok(input('Password'));
  button('Unix Socket').click(); await flush();
  assert.ok(input('Socket'));
  assert.equal(input('Host'), undefined);
  button('URL only').click(); await flush();
  assert.equal(input('URL').value, 'jdbc:mysql://localhost:3306');
  assert.equal(input('Database'), undefined);
  button('default').click(); await flush();
  for (const [label, value] of [['Name', 'Local source'], ['User', 'dev'], ['Database', 'app'], ['Password', 'wrong']]) {
    const field = input(label); field.value = value; field.listeners.get('input')();
  }
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(operations.filter(item => item[0] === 'test').length, 1);
  assert.equal(stored.size, 0);
  const failure = descendants(dialog()).find(child => child.className === 'rb-datasources-test-popup');
  assert.ok(failure);
  assert.ok(descendants(failure).some(child => child.textContent === 'The database server rejected the user name or password.'));
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('wrong')), false);
  const password = input('Password'); password.value = 'correct'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(operations.filter(item => item[0] === 'test').length, 2);
  assert.equal(stored.size, 0);
  const save = input('Save'); save.value = 'never'; save.listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal([...stored.values()][0].profile.comment, 'Reporting source');
  assert.equal(operations.find(item => item[0] === 'save')[2], false);
  assert.equal(input('Password').value, '');
  button('SSH/SSL').click(); await flush();
  const tls = input('TLS'); tls.value = 'verify'; tls.listeners.get('change')();
  await flush(); await flush();
  assert.ok(input('Certificate DNS name'));
  button('General').click(); await flush();
  const unsavedName = input('Name'); unsavedName.value = 'Unapplied rename'; unsavedName.listeners.get('input')();
  const unsavedComment = input('Comment'); unsavedComment.value = 'Unapplied comment'; unsavedComment.listeners.get('input')();
  assert.equal(button('Apply').disabled, false);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 1);
  assert.equal([...stored.values()][0].profile.name, 'Local source');
  assert.equal([...stored.values()][0].profile.comment, 'Reporting source');
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await flush();
  button('MariaDB').click(); await flush();
  assert.equal(input('Driver').value, 'mariadb');
  assert.equal(input('URL').value, 'jdbc:mariadb://localhost:3306');
  assert.equal(button('Add comment').disabled, false);
  button('Add comment').click(); await flush(); await flush();
  const mariadbComment = input('Comment'); assert.ok(mariadbComment);
  mariadbComment.value = 'Staging source'; mariadbComment.listeners.get('input')();
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('bundled MySQL-compatible driver')), true);
  assert.deepEqual(input('Save').children.map(child => child.attributes.get('value')),
    ['never', 'forSession', 'untilRestart', 'forever']);
  assert.equal(input('Save').children.every(child => child.disabled === false), true);
  for (const [label, value] of [['Name', 'Unapplied source'], ['User', 'dev'],
    ['Database', 'sample'], ['Password', 'ephemeral-078']]) {
    const field = input(label); field.value = value; field.listeners.get('input')();
  }
  const policy = input('Save'); policy.value = 'forSession'; policy.listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 2);
  assert.equal([...stored.values()].find(row => row.profile.name === 'Unapplied source')?.profile.comment, 'Staging source');
  assert.equal([...stored.values()].find(row => row.profile.name === 'Unapplied source')?.passwordPolicy, 'forSession');
  assert.equal(operations.at(-1)[2], false);
  assert.equal(JSON.stringify([...stored.values()]).includes('ephemeral-078'), false);
  button('Close').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 2);
});

test('central Data Sources Options renders session control and reviews connected Apply Changes', async () => {
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Shared MySQL',
    provider: 'mysql', group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }, ssh: null, sessionControl: 'single-shared' };
  let saved = { id: profile.id, profile, revision: 1, hasSavedPassword: false, passwordPolicy: 'never' };
  const decisions = [];
  const manager = { list: () => [structuredClone(saved)],
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save(request) {
      decisions.push(request.sessionModeApply);
      saved = { ...saved, profile: structuredClone(request.profile), revision: saved.revision + 1 };
      return structuredClone(saved);
    }, async remove() { throw Error('No removal expected.'); } };
  const database = { activeConnectionProfile: () => ({ id: profile.id }), hasProfileConsole: () => false };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { selectedId: options?.selectedId,
        engine: options?.engine, database });
      return { sessionId: 'session-control-central', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const backdrop = () => dataSourcesBackdrop(workbench);
  const dialog = () => backdrop()?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const review = () => backdrop()?.children.find(child => child.className.includes('rb-datasources-session-overlay'));
  const reviewButton = label => descendants(review()).find(child => child.tag === 'button' && child.textContent === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'single-shared');
  assert.ok(descendants(dialog()).some(child => child.textContent === 'Connection settings'));
  input('Session control').value = 'shared-introspection'; input('Session control').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.ok(review()); assert.equal(review().children[0].attributes.get('aria-label'), 'Apply Changes');
  reviewButton('Cancel').click(); await flush();
  assert.deepEqual(decisions, []); assert.equal(saved.profile.sessionControl, 'single-shared');
  button('Apply').click(); await flush(); await flush();
  reviewButton('No').click(); await flush(); await flush();
  assert.deepEqual(decisions, ['keep']);
  assert.equal(saved.profile.sessionControl, 'shared-introspection');
  assert.equal(review(), undefined);
  const mode = input('Session control'); mode.value = 'dedicated'; mode.listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  reviewButton('Yes').click(); await flush(); await flush();
  assert.deepEqual(decisions, ['keep', 'disconnect']);
  assert.equal(saved.profile.sessionControl, 'dedicated');
  button('Close').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'single-shared');
  button('Cancel').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MariaDB' });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'single-shared');
  button('Cancel').click(); await flush();

  delete saved.profile.sessionControl;
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'legacy');
  button('Cancel').click(); await flush();
});

test('Data Sources and Drivers Schemas checkboxes share the connected catalog and honor Cancel and Apply', async () => {
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Local MySQL',
    provider: 'mysql', group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }, ssh: null };
  const saved = { id: profile.id, profile, revision: 1, hasSavedPassword: false };
  const manager = { list: () => [structuredClone(saved)],
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save() { throw Error('Schema selection must not save the profile.'); },
    async remove() { throw Error('Schema selection must not remove the profile.'); } };
  const live = { connection: 'mysql-1', epoch: 3, database: 'app', generation: 1 };
  const selected = ['app'], commits = [];
  const schemaCatalog = { currentOffer: () => ({ ...live }),
    async visibleSchemas() { return { names: ['app', 'audit'], kinds: [], truncated: false }; },
    selection: () => ({ schemas: [...selected], excluded: [] }),
    async select(names, offer) {
      assert.deepEqual(offer, live);
      selected.splice(0, selected.length, ...names); commits.push([...names]); live.generation++;
    } };
  const database = { activeConnectionProfile: () => profile };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { selectedId: profile.id, schemaCatalog, database });
      return { sessionId: 'schemas-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Schemas').click(); await flush(); await flush();
  assert.equal(input('Database'), undefined);
  assert.equal(input('Introspect schema app').checked, true);
  assert.equal(input('Introspect schema audit').checked, false);
  assert.equal(button('Apply').disabled, true);
  input('Introspect schema audit').checked = true;
  input('Introspect schema audit').listeners.get('change')(); await flush(); await flush();
  assert.equal(button('Apply').disabled, false);
  assert.deepEqual(selected, ['app']);
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(selected, ['app']);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(commits, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Schemas').click(); await flush(); await flush();
  input('Introspect schema audit').checked = true;
  input('Introspect schema audit').listeners.get('change')(); await flush(); await flush();
  button('Apply').click(); await flush(); await flush();
  assert.deepEqual(selected, ['app', 'audit']);
  assert.deepEqual(commits, [['app', 'audit']]);
  assert.equal(button('Apply').disabled, true);
  button('Close').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('Data source template button opens its name dialog and reuses settings from the left template section', async () => {
  const source = { id: '11111111-1111-4111-8111-111111111111', name: 'Shared MySQL',
    provider: 'mysql', group: '', color: 'none', host: 'mysql.example.test', port: 3306,
    user: 'operator', database: 'app', tls: { mode: 'disabled' }, ssh: null };
  const stored = new Map([[source.id, { id: source.id, profile: source, revision: 1,
    hasSavedPassword: true, passwordPolicy: 'forever' }]]);
  const persisted = new Map();
  const templateAdapter = createDataSourceTemplates({ state: {
    get: (key, fallback) => structuredClone(persisted.get(key) ?? fallback),
    async update(key, value) { persisted.set(key, structuredClone(value)); }
  } });
  const manager = { list: () => structuredClone([...stored.values()]),
    async test() { throw Error('No connection should open.'); },
    async save(request) {
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: request.rememberPassword, passwordPolicy: request.passwordPolicy };
      stored.set(row.id, row); return row;
    }, async remove({ id }) { stored.delete(id); } };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { selectedId: options?.selectedId, templateAdapter });
      return { sessionId: 'template-dialog-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const backdrop = () => dataSourcesBackdrop(workbench);
  const dialog = () => backdrop()?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const nameDialog = () => backdrop()?.children.find(child => child.className.includes('rb-datasources-template-overlay'));
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: source.id });
  await flush();
  assert.equal(button('Save as Template').disabled, false);
  assert.equal(button('Save as Template').parentElement.className, 'rb-datasources-tabs-row');
  button('Save as Template').click(); await flush(); await flush();
  assert.equal(nameDialog().children[0].attributes.get('aria-label'), 'Save Data Source as Template');
  const modalButton = label => descendants(nameDialog()).find(child => child.tag === 'button' && child.textContent === label);
  modalButton('Cancel').click(); await flush();
  assert.equal(nameDialog(), undefined);
  assert.equal(templateAdapter.list().length, 0);
  button('Save as Template').click(); await flush(); await flush();
  const name = descendants(nameDialog()).find(child => child.attributes.get('aria-label') === 'Template name');
  name.value = 'Reusable MySQL';
  modalButton('OK').click(); await flush(); await flush();
  assert.equal(nameDialog(), undefined);
  assert.equal(session.snapshot().section, 'Data Source Templates');
  assert.equal(button('Data Source Templates').classList.contains('rb-datasources-selected'), true);
  assert.equal(button('Create Data Source').disabled, false);
  assert.equal(templateAdapter.list().length, 0, 'outer Apply owns persistence');
  button('Create Data Source').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.host, source.host);
  assert.equal(session.snapshot().selected.profile.user, '');
  assert.equal(session.snapshot().selected.passwordPolicy, 'never');
  assert.equal(input('User').value, '');
  const user = input('User'); user.value = 'new-user'; user.listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(templateAdapter.list().length, 1);
  assert.equal(stored.size, 2);
  assert.equal(JSON.stringify([...persisted.values()]).includes('operator'), false);
});

test('invalid data source comment keeps the visible draft and other fields until corrected', async () => {
  const stored = new Map(), saves = [];
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save(request) {
      saves.push(request.profile.name);
      const row = { id: request.profile.id, profile: structuredClone(request.profile),
        revision: 1, hasSavedPassword: false, passwordPolicy: request.passwordPolicy };
      stored.set(row.id, row); return row;
    },
    async remove(request) { stored.delete(request.id); }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine });
      return { sessionId: 'invalid-comment-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await flush();
  button('MySQL').click(); await flush();
  button('Add comment').click(); await flush(); await flush();
  for (const [label, value] of [['Name', 'Reviewed source'], ['User', 'dev'], ['Database', 'app'],
    ['Comment', 'password=private']]) {
    const field = input(label); field.value = value; field.listeners.get('input')();
  }
  const policy = input('Save'); policy.value = 'never'; policy.listeners.get('change')();
  for (let attempt = 0; attempt < 2; attempt++) {
    button('Apply').click(); await flush(); await flush();
    assert.equal(stored.size, 0, 'an invalid visible draft must never be silently skipped');
    assert.equal(input('Name').value, 'Reviewed source');
    assert.equal(input('User').value, 'dev');
    assert.equal(input('Database').value, 'app');
    assert.equal(input('Comment').value, 'password=private');
    assert.equal(input('Save').value, 'never');
    assert.equal(button('Apply').disabled, false);
  }
  const comment = input('Comment'); comment.value = 'Reviewed connection'; comment.listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.deepEqual(saves, ['Reviewed source']);
  assert.equal([...stored.values()][0].profile.comment, 'Reviewed connection');
  assert.equal([...stored.values()][0].profile.user, 'dev');
  assert.equal([...stored.values()][0].profile.database, 'app');
  assert.equal([...stored.values()][0].passwordPolicy, 'never');
});

test('Drivers tab edits and tests a custom JDBC driver before Apply and opens the saved connection', async () => {
  const saved = new Map(), calls = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const driverAdapter = {
    list: () => [...saved.values()].map(row => structuredClone(row)),
    normalize: profile => structuredClone(profile),
    async test(request) {
      calls.push(['test', request.profile.driverClass, request.url, request.user, request.password]);
      return { database: 'TEST', serverVersion: '2.2', product: 'H2', objects: 1 };
    },
    async save({ profile }) {
      calls.push(['save', profile.name]);
      const row = { id: profile.id, profile: structuredClone(profile), revision: 'r1' };
      saved.set(row.id, row); return row;
    },
    async remove({ id }) { saved.delete(id); return { removed: true }; }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter });
      return { sessionId: 'custom-driver-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.dialogPickCustomDriverJars'() {
      calls.push(['pick']); return ['C:\\drivers\\h2.jar', 'C:\\drivers\\helper.jar'];
    },
    'rocketbrain.jdbc.openProfile'(request) { calls.push(['open', request.profileId]); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const labeled = label => descendants(dialog()).filter(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  button('Drivers').click(); await flush();
  assert.equal(labeled('Add driver').length, 1);
  button('Amazon Athena').click(); await flush();
  assert.equal(button('Create Data Source').disabled, true,
    'a Basic row must not offer a source path when the custom source adapter is absent');
  assert.equal(descendants(dialog()).some(child =>
    String(child.textContent || '').includes('User driver setup is unavailable')), true);
  workbench.auxiliaryWindows[0].window.sendKey({ key: 'Insert', altKey: true, ctrlKey: false, shiftKey: false,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(labeled('Class').length, 1);
  for (const [label, value] of [['Name', 'H2 local'], ['Class', 'org.h2.Driver'],
    ['URL template', 'jdbc:h2:file:{database}'], ['User', 'sa']]) {
    const field = labeled(label)[0]; field.value = value; field.listeners.get('input')();
  }
  button('Choose JARs…').click(); await flush(); await flush();
  assert.equal(session.snapshot().selectedDriver.profile.jar, 'C:\\drivers\\h2.jar');
  assert.deepEqual(session.snapshot().selectedDriver.profile.libraries, ['C:\\drivers\\helper.jar']);
  const testUrl = labeled('JDBC URL')[0]; testUrl.value = 'jdbc:h2:file:C:/owned/test';
  testUrl.listeners.get('input')();
  const testUser = labeled('User').at(-1); testUser.value = 'sa'; testUser.listeners.get('input')();
  const password = labeled('Password')[0]; password.value = 'secret-for-test'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(calls.find(call => call[0] === 'test'),
    ['test', 'org.h2.Driver', 'jdbc:h2:file:C:/owned/test', 'sa', 'secret-for-test']);
  assert.equal(saved.size, 0);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('secret-for-test')), false);
  button('Apply').click(); await flush(); await flush();
  assert.equal(saved.size, 1);
  assert.ok(button('Open Connection'));
  const id = [...saved.keys()][0];
  button('Open Connection').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls.find(call => call[0] === 'open'), ['open', id]);
});

test('Basic Support driver row leads to a generic JDBC draft without claiming named provider support', async () => {
  const drivers = new Map(), sources = new Map();
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const driverAdapter = {
    list: () => [...drivers.values()].map(row => structuredClone(row)),
    async test() { return { ok: true }; },
    normalize(profile) {
      if (!profile.name || !profile.jar || !profile.driverClass || !profile.urlTemplate.startsWith('jdbc:'))
        throw Object.assign(Error('Incomplete driver.'), { code: 'ROCKETBRAIN_JDBC_DRIVER_DIALOG' });
      return structuredClone(profile);
    },
    async save({ profile }) {
      const row = { id: profile.id, profile: structuredClone(profile), revision: 'd1' };
      drivers.set(row.id, row); return structuredClone(row);
    },
    async remove({ id }) { drivers.delete(id); }
  };
  const customJdbcAdapter = {
    list: () => [...sources.values()].map(row => structuredClone(row)),
    async open() { return { close() {} }; },
    normalize(profile) {
      if (!profile.jdbcUrl.startsWith('jdbc:') || profile.jdbcUrl.includes('{'))
        throw Object.assign(Error('Complete the JDBC URL.'), { code: 'ROCKETBRAIN_JDBC_SOURCE' });
      return structuredClone(profile);
    },
    async test({ profile, password }) {
      assert.equal(profile.jdbcUrl, 'jdbc:fixture:reports');
      assert.equal(password, 'attempt-secret');
      return { database: 'reports', serverVersion: '1' };
    },
    async save({ profile }) {
      const row = { id: profile.id, profile: structuredClone(profile), revision: 's1',
        engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false };
      sources.set(row.id, row); return structuredClone(row);
    },
    async remove({ id }) { sources.delete(id); }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter, customJdbcAdapter });
      return { sessionId: 'basic-jdbc-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.dialogPickCustomDriverJars'() { return ['C:\\drivers\\fixture.jar']; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const openBasic = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await flush();
    const provider = button('Amazon Athena');
    assert.ok(provider, 'the central Add list contains the Basic provider');
    assert.equal(provider.disabled, false, 'the Basic provider opens its user-driver setup');
    assert.equal(button('Amazon DocumentDB').disabled, true,
      'a Complete provider without a dedicated route stays unavailable');
    provider.click(); await flush();
    assert.equal(session.snapshot().driverId, 'DG-VENDOR-30');
    assert.equal(session.snapshot().customJdbcRouteAvailable, true);
    assert.equal(button('Create Data Source').disabled, false);
    const settings = descendants(dialog()).find(child => child.className === 'rb-datasources-content');
    assert.equal(descendants(settings).includes(button('Create Data Source')), true);
    assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('local JAR and Class')), true);
  };

  await openBasic();
  button('Create Data Source').click(); await flush();
  assert.equal(session.snapshot().selectedDriver.created, true);
  assert.equal(session.snapshot().selectedDriver.profile.name, 'Amazon Athena');
  assert.equal(session.snapshot().dataSources.length, 0);
  const cancelledName = input('Name'); cancelledName.value = 'Discard this driver';
  cancelledName.listeners.get('input')();
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(drivers.size, 0);

  await openBasic();
  button('Create Data Source').click(); await flush();
  const name = input('Name'); name.value = 'Approved fixture'; name.listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(session.snapshot().lastApply.failed, true);
  assert.match(session.snapshot().problem.message, /Review the custom driver fields/);
  assert.equal(input('Name').value, 'Approved fixture');
  assert.equal(drivers.size, 0);
  const driverClass = input('Class'); driverClass.value = 'fixture.sql.Driver'; driverClass.listeners.get('input')();
  const template = input('URL template'); template.value = 'jdbc:fixture:{database}';
  template.listeners.get('input')();
  button('Choose JARs…').click(); await flush(); await flush();
  button('Apply').click(); await flush(); await flush();
  assert.equal(drivers.size, 1);
  assert.equal(session.snapshot().selectedDriver.created, false);
  assert.ok(button('Create Data Source'));
  button('Create Data Source').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'custom-jdbc');
  assert.equal(session.snapshot().selected.profile.name, 'New Approved fixture Data Source');
  const url = input('URL'); url.value = 'jdbc:fixture:reports'; url.listeners.get('input')();
  const password = input('Password'); password.value = 'attempt-secret'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(JSON.stringify(session.snapshot()).includes('attempt-secret'), false);
  button('Apply').click(); await flush(); await flush();
  assert.equal(sources.size, 1);
  assert.equal(JSON.stringify([...sources.values()]).includes('attempt-secret'), false);
  button('Close').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog'); await flush();
  assert.equal(session.snapshot().dataSources.length, 1);
  assert.equal(session.snapshot().customDrivers.length, 1);
  assert.equal(session.snapshot().dataSources[0].engine, 'custom-jdbc');
  assert.equal(session.snapshot().drivers.find(item => item.name === 'Amazon Athena').dialogAdapter, null);
  button('Cancel').click(); await flush();
});

test('a saved custom driver creates a central read-only data source with Test and Apply', async () => {
  const driverId = '33333333-3333-4333-8333-333333333333';
  const driver = { id: driverId, revision: 'd1', profile: { id: driverId, name: 'Fixture JDBC',
    driverClass: 'fixture.sql.Driver', jar: 'C:\\fixture.jar', libraries: [],
    urlTemplate: 'jdbc:fixture:{database}', user: 'reader' } };
  const stored = new Map(), calls = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const driverAdapter = { list: () => [structuredClone(driver)], normalize: profile => profile };
  const customJdbcAdapter = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    normalize: profile => structuredClone(profile),
    async test({ profile, password }) {
      calls.push(['test', profile.jdbcUrl, password]);
      return { database: 'fixture', serverVersion: '1' };
    },
    async save({ profile }) {
      calls.push(['save', profile.name]);
      const row = { id: profile.id, profile: structuredClone(profile), revision: 's1',
        engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false };
      stored.set(row.id, row); return structuredClone(row);
    },
    async remove({ id }) { stored.delete(id); return { removed: true }; }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter, customJdbcAdapter });
      return { sessionId: 'custom-source-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.openSource'(request) { calls.push(['open', request.sourceId]); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  button('Drivers').click(); await flush();
  input('Fixture JDBC custom driver').click(); await flush();
  button('Create Data Source').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'custom-jdbc');
  assert.equal(input('Driver').value, driverId);
  assert.equal(input('Save').value, 'never');
  const url = input('URL'); url.value = 'jdbc:fixture:reports'; url.listeners.get('input')();
  const password = input('Password'); password.value = 'one-time-secret'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(calls.find(call => call[0] === 'test'), ['test', 'jdbc:fixture:reports', 'one-time-secret']);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('one-time-secret'), false);
  const id = [...stored.keys()][0];
  const sourceItem = descendants(dialog()).find(child => child.attributes.get('aria-label') ===
    'New Fixture JDBC Data Source data source');
  sourceItem.focus();
  workbench.auxiliaryWindows[0].window.sendKey({ key: 'b', ctrlKey: true, altKey: false, shiftKey: false,
    target: sourceItem, preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(session.snapshot().section, 'Drivers');
  assert.equal(session.snapshot().selectedDriverId, driverId);
  button('Data Sources').click(); await flush();
  assert.ok(button('Open Connection'));
  button('Open Connection').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls.find(call => call[0] === 'open'), ['open', id]);
});

test('Drivers version selector stages approved files and Roll Back Changes discards the draft', async () => {
  const driverId = '33333333-3333-4333-8333-333333333333';
  const version1 = '44444444-4444-4444-8444-444444444444';
  const version2 = '55555555-5555-4555-8555-555555555555';
  const versions = [
    { id: version1, name: 'Initial driver', driverClass: 'fixture.Driver',
      jar: 'C:\\drivers\\v1.jar', libraries: [] },
    { id: version2, name: 'Driver 2', driverClass: 'fixture.DriverV2',
      jar: 'C:\\drivers\\v2.jar', libraries: ['C:\\drivers\\helper.jar'] }
  ];
  let saved = { id: driverId, revision: 'r1', selectedVersion: version1, versions,
    profile: { id: driverId, name: 'Fixture JDBC', driverClass: versions[0].driverClass,
      jar: versions[0].jar, libraries: [], urlTemplate: 'jdbc:fixture:{database}', user: '' } };
  const saves = [];
  const driverAdapter = {
    list: () => [structuredClone(saved)], normalize: profile => structuredClone(profile),
    async save({ profile, selectedVersion }) {
      saves.push(selectedVersion);
      saved = { ...saved, profile: structuredClone(profile), selectedVersion, revision: 'r2' };
      return structuredClone(saved);
    }
  };
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter });
      return { sessionId: 'version-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  button('Drivers').click(); await flush();
  input('Fixture JDBC custom driver').click(); await flush();
  assert.equal(input('Driver Files Version').value, version1);
  input('Driver Files Version').value = version2;
  input('Driver Files Version').listeners.get('change')(); await flush(); await flush();
  assert.equal(session.snapshot().selectedDriver.selectedVersion, version2);
  assert.equal(input('Class').value, 'fixture.DriverV2');
  assert.equal(input('Driver JAR').value, 'C:\\drivers\\v2.jar');
  assert.equal(input('Additional JARs').value, 'C:\\drivers\\helper.jar');
  assert.equal(saved.selectedVersion, version1, 'selection alone must not save the driver');
  button('Roll Back Changes').click(); await flush(); await flush();
  assert.equal(input('Driver Files Version').value, version1);
  assert.equal(input('Class').value, 'fixture.Driver');
  assert.equal(session.snapshot().actions.apply, false);
  input('Driver Files Version').value = version2;
  input('Driver Files Version').listeners.get('change')(); await flush(); await flush();
  button('Apply').click(); await flush(); await flush();
  assert.deepEqual(saves, [version2]);
  assert.equal(saved.selectedVersion, version2);
  assert.equal(saved.profile.jar, 'C:\\drivers\\v2.jar');
  assert.equal(input('Driver Files Version').value, version2);
});

test('Explorer duplicate opens a numbered central draft and saves it only after Apply', async () => {
  const sourceId = '11111111-1111-4111-8111-111111111111';
  const source = { id: sourceId, profile: { id: sourceId, name: 'Local dev', group: '', color: 'none',
    host: '127.0.0.1', port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' }, ssh: null },
  revision: 1, hasSavedPassword: true };
  const stored = new Map([[sourceId, source]]);
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test() { throw Error('Duplicating must not connect.'); },
    async save(request) {
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: request.rememberPassword === true };
      stored.set(row.id, row); return row;
    },
    async duplicate(request) {
      const original = stored.get(request.id);
      assert.equal(original.revision, request.revision);
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: original.hasSavedPassword, passwordPolicy: 'forever' };
      stored.set(row.id, row); return row;
    },
    async remove() { throw Error('Duplicating must not remove.'); }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, options);
      return { sessionId: 'duplicate-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const name = () => descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Name');

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { selectedId: sourceId, startDuplicate: true });
  assert.equal(dialog().attributes.get('aria-label'), 'Data Sources and Drivers');
  assert.equal(name().value, 'Local dev [2]');
  assert.equal(button('Apply').disabled, false);
  assert.equal(stored.size, 1);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 1);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { selectedId: sourceId, startDuplicate: true });
  name().value = 'Local dev staging'; name().listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 2);
  assert.equal([...stored.values()].find(row => row.id !== sourceId).profile.name, 'Local dev staging');
  assert.equal([...stored.values()].find(row => row.id !== sourceId).hasSavedPassword, true);
  assert.equal(button('Apply').disabled, true);
  assert.ok(button('Close'));
  button('Close').click();
  await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 2);

  const copy = [...stored.values()].find(row => row.id !== sourceId);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: copy.id });
  name().value = 'Local dev edited'; name().listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.ok(button('Close'));
  name().value = 'Discarded edit'; name().listeners.get('input')();
  assert.ok(button('Cancel'));
  assert.equal(button('Close'), undefined);
  button('Cancel').click(); await flush();
  assert.equal(stored.get(copy.id).profile.name, 'Local dev edited');
});

test('legacy unclassified database profile asks for a driver before showing a JDBC URL', async () => {
  const legacy = { id: '11111111-1111-4111-8111-111111111111',
    profile: { id: '11111111-1111-4111-8111-111111111111', name: 'Legacy source',
      group: '', color: 'none', host: 'localhost', port: 3306, user: 'dev', database: 'app',
      tls: { mode: 'disabled' }, ssh: null }, revision: 1, hasSavedPassword: false,
    observed: { serverVersion: '8.4.13' } };
  const manager = { list: () => [structuredClone(legacy)], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { selectedId: legacy.id });
      return { sessionId: 'legacy-provider-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog'); await flush();
  assert.equal(input('Driver').value, 'mysql-family');
  assert.equal(input('Driver').disabled, false);
  assert.equal(input('URL').value, '');
  assert.equal(input('URL').disabled, true);
  assert.equal(button('URL only').disabled, true);
  const driver = input('Driver'); driver.value = 'mariadb'; driver.listeners.get('change')();
  await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.provider, 'mariadb');
  assert.equal(input('Driver').value, 'mariadb');
  assert.equal(input('URL').value, 'jdbc:mariadb://localhost:3306/app');
  button('Cancel').click(); await flush();
  assert.equal(legacy.profile.provider, undefined);
});

test('Data Sources dialog shows a partial Apply instead of implying atomic success', async () => {
  const stored = new Map(); let session;
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save(request) {
      if (request.profile.name === 'Second') throw Object.assign(Error('Second source failed to save.'),
        { code: 'ROCKETBRAIN_PROFILE' });
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: false };
      stored.set(row.id, row); return row;
    },
    async remove() {}
  };
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager);
      return { sessionId: 'partial-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const enter = name => {
    for (const [label, value] of [['Name', name], ['User', 'dev'], ['Database', 'app']]) {
      const field = input(label); field.value = value; field.listeners.get('input')();
    }
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('MySQL').click(); await flush(); enter('First');
  descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Add data source').click();
  await flush(); button('MariaDB').click(); await flush(); enter('Second');
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('1 of 2 changes were applied')), true);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('Second source failed')), true);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('first-run Import Settings shows source outcomes and persists manual Settings choice', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const text = () => descendants(workbench.firstRun).map(element => element.textContent).filter(Boolean);
  const click = async label => {
    descendants(workbench.firstRun).find(element => element.tag === 'button' && element.textContent === label).click();
    await flush();
  };
  await flush();
  assert.ok(workbench.firstRun);
  assert.equal(workbench.firstRun.attributes.get('aria-modal'), 'true');
  assert.equal(workbench.root.children.find(child => child.className === 'rb-workbench-style').inert, true);
  const firstChoice = descendants(workbench.firstRun).find(element => element.textContent === 'JetBrains IDEs');
  const secondChoice = descendants(workbench.firstRun).find(element => element.textContent === 'Visual Studio Code');
  assert.equal(workbench.activeElement, firstChoice);
  let blocked = 0;
  const key = (key, shiftKey = false) => workbench.firstRun.listeners.get('keydown')({ key, shiftKey,
    preventDefault() { blocked++; }, stopImmediatePropagation() { blocked++; } });
  key('Tab');
  assert.equal(workbench.activeElement, secondChoice);
  key('Tab', true);
  assert.equal(workbench.activeElement, firstChoice);
  assert.equal(blocked, 4);
  for (const label of ['JetBrains IDEs', 'Visual Studio Code', 'Skip Import', 'Other Options']) {
    assert.ok(text().includes(label));
  }
  await click('JetBrains IDEs');
  assert.ok(text().includes('Choose Exported Code Style…'));
  key('Escape');
  assert.ok(text().includes('Visual Studio Code'));
  await click('JetBrains IDEs');
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
  await click('Back');
  await click('Visual Studio Code');
  assert.ok(text().some(value => value.includes('No Visual Studio Code settings profile was found')));
  await click('Back');
  await click('Other Options');
  assert.ok(text().includes('Open Settings'));
  await click('Open Settings');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(workbench.root.children.find(child => child.className === 'rb-workbench-style').inert, undefined);
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.desktop.settingsDialog'));
  assert.equal(workbench.homeEditor.hidden, false);
  const reopened = createWorkbench('intellij', false, 0, [], { profileStorage });
  assert.equal(reopened.firstRun, undefined);
});

test('first-run JetBrains exported code style requires a selected preview and preserves cancellation', async () => {
  const profileStorage = new Map();
  let selectedFile, applied;
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseAndPreview': () => {
        if (!selectedFile) return undefined;
        return { token: 'review-style', source: 'JetBrains.editorconfig', excluded: 'Other settings are not imported.',
          entries: [
            { key: 'editor.tabSize', label: 'Indent width', value: 4, changed: true },
            { key: 'files.insertFinalNewline', label: 'Final newline', value: true, changed: true },
          ] };
      },
      'rocketbrain.desktop.jetbrainsCodeStyle.apply': (token, keys) => {
        applied = { token, keys };
        return { count: keys.length };
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === label);
  const click = async label => { button(label).click(); await flush(); };
  await click('JetBrains IDEs');
  await click('Choose Exported Code Style…');
  assert.equal(applied, undefined);
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
  selectedFile = true;
  await click('Choose Exported Code Style…');
  assert.ok(button('☑ Indent width: 4'));
  await click('☑ Final newline: true');
  assert.ok(button('☐ Final newline: true'));
  await click('Import Selected Settings');
  assert.equal(applied.token, 'review-style');
  assert.deepEqual(Array.from(applied.keys), ['editor.tabSize']);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(workbench.firstRun, undefined);
});

test('JetBrains first-run import exposes detected profiles, older versions, and ZIP review', async () => {
  const profileStorage = new Map();
  let profileCalls = 0, zipCalls = 0, applied = 0;
  const cancelledTokens = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.sources': () => [
        { id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false },
        { id: 'datagrip-old', label: 'DataGrip 2025.2', older: true },
      ],
      'rocketbrain.desktop.jetbrainsCodeStyle.previewProfile': id => {
        assert.equal(id, 'idea');
        profileCalls++;
        return { token: 'profile-review', source: 'IntelliJ IDEA 2026.3 · Default.xml',
          excluded: 'Only default indentation is supported.',
          entries: [{ key: 'editor.tabSize', label: 'Default indent width', value: 4, changed: true }] };
      },
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveAndPreview': () => {
        zipCalls++;
        return { token: 'zip-review', source: 'settings.zip · Default.xml',
          excluded: 'Only default indentation is supported.',
          entries: [{ key: 'editor.tabSize', label: 'Default indent width', value: 6, changed: true }] };
      },
      'rocketbrain.desktop.jetbrainsCodeStyle.cancel': token => { cancelledTokens.push(token); return true; },
      'rocketbrain.desktop.jetbrainsCodeStyle.apply': (token, keys) => {
        assert.equal(token, 'zip-review');
        assert.deepEqual([...keys], ['editor.tabSize']);
        applied++;
        return { count: 1 };
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  await click('JetBrains IDEs');
  assert.ok(button('IntelliJ IDEA 2026.3'));
  assert.equal(button('DataGrip 2025.2'), undefined);
  await click('Other Options');
  assert.ok(button('DataGrip 2025.2'));
  await click('IntelliJ IDEA 2026.3');
  assert.equal(profileCalls, 1);
  assert.ok(button('☑ Default indent width: 4'));
  assert.equal(applied, 0);
  await click('Back');
  assert.deepEqual(cancelledTokens, ['profile-review']);
  await click('Choose Exported Settings ZIP…');
  assert.equal(zipCalls, 1);
  assert.ok(button('☑ Default indent width: 6'));
  await click('Import Selected Settings');
  assert.equal(applied, 1);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(workbench.firstRun, undefined);
  assert.deepEqual(cancelledTokens, ['profile-review', 'zip-review']);
});

test('late JetBrains preview cannot reopen a left view or replace a newer review', async () => {
  const pending = [];
  const cancelled = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.sources': () => [
        { id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false },
      ],
      'rocketbrain.desktop.jetbrainsCodeStyle.previewProfile': () =>
        new Promise(resolve => pending.push(resolve)),
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveAndPreview': () =>
        new Promise(resolve => pending.push(resolve)),
      'rocketbrain.desktop.jetbrainsCodeStyle.cancel': token => { cancelled.push(token); return true; },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  const preview = (token, value) => ({ token, source: token, excluded: '',
    entries: [{ key: 'editor.tabSize', label: 'Default indent width', value, changed: true }] });
  const key = name => workbench.firstRun.listeners.get('keydown')({ key: name,
    preventDefault() {}, stopImmediatePropagation() {} });

  await click('JetBrains IDEs');
  await click('IntelliJ IDEA 2026.3');
  assert.equal(pending.length, 1);
  await click('Back');
  pending[0](preview('back-token', 2));
  await flush();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['back-token']);

  await click('JetBrains IDEs');
  await click('IntelliJ IDEA 2026.3');
  key('Escape');
  pending[1](preview('escape-token', 3));
  await flush();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['back-token', 'escape-token']);

  await click('JetBrains IDEs');
  await click('IntelliJ IDEA 2026.3');
  await click('Choose Exported Settings ZIP…');
  pending[3](preview('newer-token', 6));
  await flush();
  assert.ok(button('☑ Default indent width: 6'));
  pending[2](preview('older-token', 4));
  await flush();
  assert.ok(button('☑ Default indent width: 6'));
  assert.equal(button('☑ Default indent width: 4'), undefined);
  assert.deepEqual(cancelled, ['back-token', 'escape-token', 'older-token']);
});

test('first-run Visual Studio Code settings have a review step before application', async () => {
  const profileStorage = new Map();
  let appliedKeys;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code' }],
      'rocketbrain.desktop.settingsImport.preview': id => {
        assert.equal(id, 'code');
        return { token: 'review-1', source: 'Visual Studio Code', excluded: 'Keybindings are left out.',
          entries: [
            { key: 'editor.fontSize', value: 15, previous: 13, changed: true },
            { key: 'editor.tabSize', value: 4, changed: true },
            { key: 'editor.wordWrap', value: 'off', previous: 'off', changed: false },
          ] };
      },
      'rocketbrain.desktop.settingsImport.apply': (token, keys) => {
        assert.equal(token, 'review-1');
        appliedKeys = keys;
        return { count: 1 };
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const text = () => descendants(workbench.firstRun).map(element => element.textContent).filter(Boolean);
  const click = async label => {
    descendants(workbench.firstRun).find(element => element.tag === 'button' && element.textContent === label).click();
    await flush();
  };
  await click('Visual Studio Code');
  await flush();
  assert.ok(text().includes('Choose a profile to review before importing.'));
  await click('Visual Studio Code');
  assert.equal(appliedKeys, undefined);
  assert.ok(text().some(value => value.startsWith('☑ editor.fontSize: 15')));
  assert.ok(text().includes('Keybindings are left out.'));
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
  await click('☑ editor.fontSize: 15 (was 13)');
  assert.ok(text().some(value => value.startsWith('☐ editor.fontSize: 15')));
  assert.equal(descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === '☐ editor.fontSize: 15 (was 13)').attributes.get('aria-pressed'), 'false');
  await click('Import Editor Settings');
  assert.deepEqual([...appliedKeys], ['editor.tabSize']);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(workbench.firstRun, undefined);
  assert.ok(workbench.events.some(event => event[0] === 'info' && event[1].includes('1 editor settings')));
});

test('VS Code import Back, Escape, Skip and manual Cancel discard each preview token', async () => {
  const cancelled = [];
  let serial = 0;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code profile' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: `review-${++serial}`,
        source: 'Visual Studio Code', excluded: '',
        entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.cancel': token => { cancelled.push(token); return true; },
      'rocketbrain.desktop.settingsImport.apply': () => { throw Error('cancelled review must not apply'); },
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => undefined,
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  const escape = async () => { workbench.firstRun.listeners.get('keydown')({ key: 'Escape',
    preventDefault() {}, stopImmediatePropagation() {} }); await flush(); };

  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Back');
  assert.deepEqual(cancelled, ['review-1']);
  await click('Visual Studio Code profile');
  await escape();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['review-1', 'review-2']);
  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Continue without Import');
  assert.equal(workbench.firstRun, undefined);
  assert.deepEqual(cancelled, ['review-1', 'review-2', 'review-3']);

  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.deepEqual(cancelled, ['review-1', 'review-2', 'review-3']);
});

test('late VS Code preview cannot replace a newer review after Back or another request', async () => {
  const pending = [], cancelled = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code profile' }],
      'rocketbrain.desktop.settingsImport.preview': () => new Promise(resolve => pending.push(resolve)),
      'rocketbrain.desktop.settingsImport.cancel': token => { cancelled.push(token); return true; },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  const preview = (token, size) => ({ token, source: 'Visual Studio Code', excluded: '',
    entries: [{ key: 'editor.fontSize', value: size, changed: true }] });

  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Back');
  pending[0](preview('left-view', 13)); await flush();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['left-view']);

  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Visual Studio Code profile');
  pending[2](preview('newer', 16)); await flush();
  assert.ok(button('☑ editor.fontSize: 16 (was unset)'));
  pending[1](preview('older', 14)); await flush();
  assert.equal(button('☑ editor.fontSize: 14 (was unset)'), undefined);
  assert.deepEqual(cancelled, ['left-view', 'older']);
  await click('Back');
  assert.deepEqual(cancelled, ['left-view', 'older', 'newer']);
});

test('cancelled VS Code apply cannot reopen its review or finish first-run setup', async () => {
  let rejectApply;
  const cancelled = [];
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code profile' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: 'in-flight',
        source: 'Visual Studio Code', excluded: '',
        entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.apply': () => new Promise((resolve, reject) => { rejectApply = reject; }),
      'rocketbrain.desktop.settingsImport.cancel': token => { cancelled.push(token); return true; },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Import Editor Settings');
  assert.equal(typeof rejectApply, 'function');
  await click('Back');
  assert.deepEqual(cancelled, ['in-flight']);
  rejectApply(Error('The settings preview was cancelled.'));
  await flush();
  assert.ok(button('Visual Studio Code profile'));
  assert.equal(button('Import Editor Settings'), undefined);
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
});

test('File Manage IDE Settings asks for the settings file after setup without changing completion', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.java.v1', 'true'], ['rocketbrain.workbench.firstRunComplete.database.v1', 'true']]);
  const asked = [], workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: { 'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => { asked.push('file'); } } });
  await flush(); assert.equal(workbench.firstRun, undefined);
  assert.ok(workbench.menus.some(row => row.id === 'file' && row.item.submenu?.id === 'RocketbrainFileManageIdeSettingsMenu'));
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileManageIdeSettingsMenu' && row.item.command?.id === 'rocketbrain.desktop.importSettingsDialog'));
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog'), true); await flush();
  assert.deepEqual(asked, ['file']); assert.equal(workbench.firstRun, undefined);
  // The first start has its own page; the menu row does nothing over it.
  const fresh = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true, externalCommands: { 'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => { asked.push('again'); } } });
  await flush(); assert.ok(fresh.firstRun); assert.equal(await fresh.commands.executeCommand('rocketbrain.desktop.importSettingsDialog'), false); assert.deepEqual(asked, ['file']);
});

test('applied editor settings remain successful when completion storage fails and Retry Save does not reapply', async () => {
  const profileStorage = new Map();
  const errors = [];
  const completionKey = 'rocketbrain.workbench.firstRunComplete.java.v1';
  let failOnce = true, applyCount = 0, fontSize;
  profileStorage.set = (key, value) => {
    if (key === completionKey && failOnce) { failOnce = false; throw Error('write failed'); }
    return Map.prototype.set.call(profileStorage, key, value);
  };
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: message => errors.push(message),
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: 'single-use', source: 'Visual Studio Code',
        excluded: '', entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.apply': token => {
        assert.equal(token, 'single-use');
        applyCount++;
        fontSize = 15;
        return { count: 1 };
      }
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === label);
  const click = async label => { button(label).click(); await flush(); };
  await click('Visual Studio Code');
  await click('Visual Studio Code');
  await click('Import Editor Settings');
  await flush();
  assert.equal(fontSize, 15);
  assert.equal(applyCount, 1);
  assert.ok(workbench.firstRun);
  assert.ok(descendants(workbench.firstRun).some(element =>
    String(element.textContent || '').includes('1 editor settings were imported')));
  assert.equal(button('Import Editor Settings'), undefined, 'the consumed preview token is not offered again');
  assert.ok(button('Retry Save'));
  assert.ok(button('Continue This Session'));
  assert.ok(errors.some(message => message.includes('Editor settings were imported')));
  await click('Retry Save');
  assert.equal(profileStorage.get(completionKey), 'true');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(applyCount, 1);
});

test('persistent completion storage failure allows session use and asks again after restart', async () => {
  const profileStorage = new Map();
  const errors = [];
  const completionKey = 'rocketbrain.workbench.firstRunComplete.database.v1';
  profileStorage.set = (key, value) => {
    if (key === completionKey) throw Error('write failed');
    return Map.prototype.set.call(profileStorage, key, value);
  };
  let applyCount = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: message => errors.push(message),
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: 'single-use', source: 'Visual Studio Code',
        excluded: '', entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.apply': () => { applyCount++; return { count: 1 }; }
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === label);
  const click = async label => { button(label).click(); await flush(); };
  await click('Visual Studio Code');
  await click('Visual Studio Code');
  await click('Import Editor Settings');
  await flush();
  assert.ok(errors.some(message => message.includes('Editor settings were imported')));
  await click('Continue This Session');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(profileStorage.has(completionKey), false);
  assert.equal(applyCount, 1);
  workbench.button('Java Mode').click(); await flush();
  assert.ok(workbench.firstRun, 'Java still has its own first-run choice');
  await click('Skip Import');
  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.firstRun, undefined, 'the session keeps the completed Database mode usable');
  const reopened = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.ok(reopened.firstRun, 'a new session asks again because completion could not be persisted');
});

test('DataGrip first-run Skip Import exposes a virtual default project and Database Explorer', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.ok(workbench.firstRun);
  const skip = workbench.firstRun.children[0].children.flatMap(child => child.children)
    .flatMap(child => child.children).find(element => element.textContent === 'Skip Import');
  skip.click();
  await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(workbench.header.children[0].children[0].attributes.get('aria-label'), 'default');
  assert.equal(workbench.databaseHomeEditor.attributes.get('aria-label'), 'Welcome to DataGrip');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('first-run choices are independent for Java and DataGrip and survive a mode switch and restart', async () => {
  const profileStorage = new Map();
  const skip = workbench => {
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Skip Import').click();
  };
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  skip(workbench); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
  workbench.button('Database Mode').click(); await flush();
  assert.ok(workbench.firstRun, 'a fresh DataGrip mode offers its own settings choice');
  skip(workbench); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(workbench.header.children[0].children[0].attributes.get('aria-label'), 'default');
  workbench.button('Java Mode').click(); await flush();
  assert.equal(workbench.firstRun, undefined);
  const reopened = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.equal(reopened.firstRun, undefined);
  assert.equal(reopened.header.children[0].children[0].attributes.get('aria-label'), 'default');

  const databaseFirstStorage = new Map();
  const databaseFirst = createWorkbench('datagrip', false, 0, [],
    { profileStorage: databaseFirstStorage, firstRun: true });
  await flush();
  skip(databaseFirst); await flush();
  databaseFirst.button('Java Mode').click(); await flush();
  assert.ok(databaseFirst.firstRun, 'Java retains its own first-run choice after DataGrip completion');
});

test('a completed legacy first-run choice keeps both modes ready after upgrade', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.v1', 'true']]);
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.equal(workbench.firstRun, undefined);
  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.equal(workbench.header.children[0].children[0].attributes.get('aria-label'), 'default');
});

test('a first-run choice stays open if its profile completion cannot be saved', async () => {
  const profileStorage = new Map();
  const errors = [];
  profileStorage.set = (key, value) => {
    if (key === 'rocketbrain.workbench.firstRunComplete.database.v1') throw Error('write failed');
    return Map.prototype.set.call(profileStorage, key, value);
  };
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: message => errors.push(message) });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Skip Import').click();
  await flush();
  assert.ok(workbench.firstRun);
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
  assert.ok(errors.some(message => message.includes('could not be saved')));
});

test('a delayed settings source response cannot change the other mode first-run dialog', async () => {
  const profileStorage = new Map();
  let finishSources;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => new Promise(resolve => { finishSources = resolve; }),
    } });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const choice = label => descendants(workbench.firstRun)
    .find(item => item.tag === 'button' && item.textContent === label);
  choice('Visual Studio Code').click(); await flush();
  assert.ok(finishSources);
  workbench.button('Database Mode').click(); await flush();
  assert.ok(choice('Skip Import'));
  finishSources([{ id: 'old-source', label: 'Old Java profile' }]);
  await flush();
  assert.equal(descendants(workbench.firstRun).some(item => item.textContent === 'Old Java profile'), false);
  choice('Skip Import').click(); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
});

test('Java custom Terminal and Structure return after the first Database default layout', async () => {
  const { button, profileStorage, visible, viewContainers } = createWorkbench('intellij');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  await click('Terminal');
  await click('Structure');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  await click('Database Mode');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(visible.has(1), false);
  await click('Java Mode');
  // Structure stays split below Project, which Java shows again.
  assert.equal(viewContainers.get('outline'), 'workbench.view.extension.rocketbrain');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'true');
  assert.equal(visible.get(1), 'terminal');
});

test('a Java Project moved right returns right after Database uses its own default', async () => {
  const { button, kinds, profileStorage, root, visible } = createWorkbench('intellij');
  await flush();
  button('Project').listeners.get('contextmenu')({ clientX: 20, clientY: 70,
    preventDefault() {}, stopPropagation() {} });
  const menu = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const move = menu.children.find(child => child.children[0]?.textContent === 'Move to');
  move.children[0].listeners.get('mouseenter')();
  move.children[1].children.find(item => item.textContent === 'Right Top')
    .listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.extension.rocketbrain'), 2);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.extension.rocketbrain'), 2);
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain');
});

test('mode snapshots are taken before context changes replace the displayed composite', async () => {
  const { button, profileStorage, setStaleVisibleContainer, visible } = createWorkbench('intellij', false, 1, [], {
    onModeContextChange(actual, mode) {
      actual.set(0, mode === 'datagrip' ? 'workbench.view.explorer' : 'workbench.view.search');
    },
  });
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  await click('Project');
  await click('Project');
  setStaleVisibleContainer(0, 'workbench.view.explorer');
  await click('Database Mode');
  const javaSnapshot = JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java'));
  assert.equal(javaSnapshot.visible.sidebar, 'workbench.view.extension.rocketbrain');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');

  await click('Files');
  await click('Files');
  setStaleVisibleContainer(0, 'workbench.view.search');
  await click('Java Mode');
  const databaseSnapshot = JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.database'));
  assert.equal(databaseSnapshot.visible.sidebar, 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  await click('Database Mode');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('Default layout returns the primary side bar to the left', async () => {
  const { commands, events } = createWorkbench('intellij', false, 1, [], { sidebarPosition: 1 });
  await flush();
  await commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.ok(events.some(event => event[1] === 'workbench.action.moveSideBarLeft'));
});

test('Java default pane migrates the old 300px width while keeping View resized layouts', async () => {
  const fresh = createWorkbench('intellij', false, 1, [], { workbenchWidth: 1400 });
  await flush();
  assert.equal(fresh.partSizes.get('workbench.parts.sidebar').width, 440);

  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.java', 'default'],
    ['rocketbrain.workbench.defaultSideBarWidth.java', '300'],
  ]);
  const workbench = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']],
    { profileStorage, initialSideBarWidth: 300, workbenchWidth: 1400 });
  await flush();
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 440,
    'at the paired 1400px viewport the project/editor boundary approaches the IDEA capture');
  assert.equal(profileStorage.get('rocketbrain.workbench.defaultSideBarWidth.java'), '440');
  workbench.partSizes.set('workbench.parts.sidebar', { width: 520, height: 800 });
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 520);
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 440);
});

test('an unnamed View side bar move survives mode switches, restart, and Default reset', async () => {
  const workbench = createWorkbench('intellij');
  const { button, commands, profileStorage, partSizes } = workbench;
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 440);
  await commands.executeCommand('workbench.action.moveSideBarRight');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java')).sideBarPosition, 1);
  assert.equal(workbench.sidebarPosition, 0, 'DataGrip retains its own left default');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.sidebarPosition, 1);
  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.sidebarPosition, 1);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.sidebarPosition, 0);
  assert.equal(restored.profileStorage.get('rocketbrain.workbench.layout.java'), 'default');
});

test('an unnamed side bar resize persists before close and restores per mode', async () => {
  const workbench = createWorkbench('intellij');
  const { button, partSizes, profileStorage, windowListeners } = workbench;
  await flush();
  partSizes.set('workbench.parts.sidebar', { width: 415, height: 800 });
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 480);
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 415);
  partSizes.set('workbench.parts.sidebar', { width: 430, height: 800 });
  windowListeners.get('beforeunload')();
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java')).sizes.sidebar.width, 430);
  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 430);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 440);
});

test('an unnamed Database side bar resize survives Java and restores after restart', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  const { button, partSizes, windowListeners } = workbench;
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 480);
  partSizes.set('workbench.parts.sidebar', { width: 525, height: 800 });
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 440);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 525);
  partSizes.set('workbench.parts.sidebar', { width: 540, height: 800 });
  windowListeners.get('beforeunload')();
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.database')).sizes.sidebar.width, 540);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage });
  await flush();
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 540);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 480);
});

test('named layouts save, apply, update sizes, quick switch, and survive a profile restart', async () => {
  const settings = { pick: 'Default' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const { commands, kinds, menus, partSizes, profileStorage, root, visible } = workbench;
  await flush();
  const namedMenu = () => menus.filter(({ id }) => id?.id === 'RocketbrainLayoutsMenu').map(({ item }) => item);
  // Default runs Restore Default Layout through its own command, so it shows no Shift+F12 as in the originals.
  assert.ok(namedMenu().some(item => item.command?.title === 'Default' && item.command.icon?.id === 'check' &&
    item.command.id === 'rocketbrain.desktop.defaultLayout'));
  assert.equal(namedMenu().some(item => item.command?.title === 'Save Changes in Current Layout'), false);
  await commands.executeCommand('rocketbrain.desktop.saveCurrentLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'), undefined);

  let pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  assert.equal(layoutDialog(root).dialog.attributes.get('aria-label'), 'Save Current Layout as New');
  layoutDialog(root).action('cancel').click();
  await pending;
  assert.equal(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'), undefined);

  partSizes.set('workbench.parts.sidebar', { width: 360, height: 800 });
  pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(root).input.value = 'Review';
  layoutDialog(root).action('save').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].name, 'Review');
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), 'layout-1');
  assert.ok(namedMenu().some(item => item.title === 'Review' && item.icon?.id === 'check'));
  assert.ok(namedMenu().some(item => item.command?.title === 'Save Changes in Current Layout'));
  assert.equal(menus.some(({ id, item }) => id?.id === 'RocketbrainNamedLayout.java.layout-1' &&
    item.command?.title === 'Delete'), false, 'the active layout cannot be deleted');

  kinds.set('workbench.view.extension.rocketbrain', 2);
  visible.delete(0);
  visible.set(2, 'workbench.view.extension.rocketbrain');
  partSizes.set('workbench.parts.sidebar', { width: 230, height: 800 });
  await commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.apply');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain'), 0);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 360);

  partSizes.set('workbench.parts.sidebar', { width: 410, height: 800 });
  await commands.executeCommand('rocketbrain.desktop.saveCurrentLayout');
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0]
    .snapshot.sizes.sidebar.width, 410);
  await commands.executeCommand('rocketbrain.desktop.quickSwitchLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), '');
  assert.ok(namedMenu().some(item => item.command?.title === 'Default' && item.command.icon?.id === 'check'));
  settings.pick = 'Review';
  await commands.executeCommand('rocketbrain.desktop.quickSwitchLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), 'layout-1');
  settings.picks = ['Layout', 'Default'];
  await commands.executeCommand('rocketbrain.desktop.quickSwitchScheme');
  assert.deepEqual(workbench.events.filter(event => event[0] === 'pick').slice(-2)
    .map(event => event[1]), ['Quick Switch Scheme', 'Layout']);
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), '');
  settings.pick = 'Review';
  await commands.executeCommand('rocketbrain.desktop.quickSwitchLayout');

  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 410);
  assert.ok(restored.menus.some(({ id, item }) => id?.id === 'RocketbrainLayoutsMenu' &&
    item.title === 'Review' && item.icon?.id === 'check'));
});

test('named layout rename and delete use cancelable dialogs and stay within their mode', async () => {
  const { button, commands, menus, profileStorage, root } = createWorkbench('intellij');
  await flush();
  let pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(root).input.value = 'Daily';
  layoutDialog(root).action('save').click();
  await pending;

  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.rename');
  await flush();
  layoutDialog(root).dialog.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].name, 'Daily');

  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.rename');
  await flush();
  layoutDialog(root).input.value = 'Focused';
  layoutDialog(root).action('save').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].name, 'Focused');

  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(menus.some(({ id, item }) => id?.id === 'RocketbrainLayoutsMenu' &&
    item.title === 'Focused'), false);
  pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(root).input.value = 'Focused';
  layoutDialog(root).action('save').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1')).length, 2);

  await commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.ok(menus.some(({ id, item }) => id?.id === 'RocketbrainNamedLayout.database.layout-1' &&
    item.command?.title === 'Delete'));
  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.database.layout-1.delete');
  await flush();
  layoutDialog(root).action('cancel').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1')).length, 2);
  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.database.layout-1.delete');
  await flush();
  layoutDialog(root).action('delete').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1')).length, 1);
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].mode, 'java');
});

test('named Java and Database layouts restore their own side bar position', async () => {
  const workbench = createWorkbench('intellij');
  const { button, commands, root } = workbench;
  const save = async name => {
    const pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
    await flush();
    layoutDialog(root).input.value = name;
    layoutDialog(root).action('save').click();
    await pending;
  };
  await flush();
  await commands.executeCommand('workbench.action.moveSideBarRight');
  await save('Java Right');
  button('Database Mode').listeners.get('click')();
  await flush();
  await commands.executeCommand('workbench.action.moveSideBarLeft');
  await save('Database Left');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.sidebarPosition, 1);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.sidebarPosition, 0);
});

test('the right side comes back as Java mode left it after Database mode', async () => {
  const maven = 'workbench.view.extension.rocketbrain-maven-tools';
  let workbench;
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.mode.intellij': async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.captureCurrentLayout');
    workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
    // Database Files leaves the right side with Database mode, and Code OSS shows the next window there.
    if (workbench.visible.has(2)) workbench.visible.set(2, maven);
  } } });
  await flush();
  const click = async label => { workbench.button(label).listeners.get('click')(); await flush(); await flush(); };
  assert.equal(workbench.visible.has(2), false);
  await click('Database Mode');
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  await click('Java Mode');
  assert.equal(workbench.visible.has(2), false);
});

test('a Maven window left open does not come back in a project without Maven', async () => {
  const maven = 'workbench.view.extension.rocketbrain-maven-tools';
  const workbench = createWorkbench('intellij', false, 1, []);
  await flush();
  workbench.visible.set(2, maven);
  workbench.updateContext('rocketbrain.mavenProject', true);
  await flush();
  assert.equal(workbench.visible.get(2), maven, 'a Maven project keeps its Maven window');
  workbench.updateContext('rocketbrain.mavenProject', false);
  await flush();
  assert.equal(workbench.visible.has(2), false);
  assert.equal(workbench.javaRightTools.children.find(child => child.attributes.get('aria-label') === 'Maven').hidden, true);
});

test('Structure stays visible through mode switches after the user opens it', async () => {
  const { button, events } = createWorkbench('intellij', true, 0);
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.auxiliarybar'));

  await click('Structure');
  assert.deepEqual(events.at(-1), ['open-view', 'outline']);
  await click('Database Mode');
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'true');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === true && event[2] === 'workbench.parts.auxiliarybar'));

  // A second press hides Structure alone; Project stays.
  await click('Structure');
  assert.deepEqual(events.at(-1), ['close-view', 'outline']);
  await click('Database Mode');
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'false');
});

test('Structure rail first click opens Structure below Project for an active Java file', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    activeEditor: { resource: { scheme: 'file', fsPath: 'C:\\project\\Application.java' } },
    outlineDirectOpenFails: true,
  });
  await flush();
  assert.equal(workbench.visible.has(2), false);
  workbench.button('Structure').listeners.get('click')();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'outline.focus'));
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === 'outline').at(-1),
    ['view-container', 'outline', 'workbench.view.extension.rocketbrain', 'rocketbrain-left-bottom']);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(workbench.visible.has(2), false, 'the right dock stays closed');
  assert.equal(workbench.button('Structure').attributes.get('aria-pressed'), 'true');
});

test('a fresh Java profile closes the stock Outline but restores a user-opened Structure', async () => {
  const profileStorage = new Map();
  const first = createWorkbench('intellij', true, 1,
    [[0, 'workbench.view.extension.rocketbrain'], [2, 'outline']], { profileStorage });
  await flush();
  assert.ok(first.events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.auxiliarybar'));
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'default');
  first.button('Structure').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  const restored = createWorkbench('intellij', true, 1,
    [[0, 'workbench.view.extension.rocketbrain'], [2, 'outline']], { profileStorage });
  await flush();
  assert.equal(restored.events.some(event => event[0] === 'hidden' && event[2] === 'workbench.parts.auxiliarybar'), false);
});

test('the native shell preserves Structure restored in an opened project with saved layout', async () => {
  const { events } = createWorkbench('intellij', true, 1, [], { profileStorage: new Map([['rocketbrain.workbench.layout', 'custom']]) });
  await flush();
  assert.equal(events.some(event => event[0] === 'open-view' || event[2] === 'workbench.parts.auxiliarybar'), false);
});

test('the native tool window toggle restores only the open panes and preserves active tools', async () => {
  const { button, commands, events, visible } = createWorkbench();
  const toggle = () => commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
    await flush();
  };
  await flush();
  await flush();
  await click('Commit');
  await click('Terminal');
  const javaTools = new Map([[0, 'workbench.view.extension.rocketbrain-git-commit'], [1, 'terminal']]);
  assert.deepEqual(visible, javaTools);
  await toggle();
  assert.equal(visible.size, 0);
  assert.deepEqual(events.slice(-3), [
    ['hidden', true, 'workbench.parts.panel'],
    ['hidden', true, 'workbench.parts.sidebar'],
    ['focus-part', 'workbench.parts.editor'],
  ]);
  assert.equal(button('Terminal').attributes.get('aria-pressed'), 'false');
  await toggle();
  assert.deepEqual(visible, javaTools);
  assert.equal(button('Terminal').attributes.get('aria-pressed'), 'true');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'false');

  await click('Structure');
  await toggle();
  await click('Database Mode');
  const databaseTools = new Map([[0, 'workbench.view.extension.rocketbrain-database'],
    [2, 'workbench.view.extension.rocketbrain-database-files']]);
  assert.deepEqual(visible, databaseTools);
  await toggle();
  assert.equal(visible.size, 0);
  await toggle();
  assert.deepEqual(visible, databaseTools);
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'true');
});

test('opening a specific tool after hiding the desktop resets the restore point', async () => {
  const { button, commands, visible } = createWorkbench('datagrip');
  const toggle = () => commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  await flush();
  await toggle();
  button('Database Output').listeners.get('click')();
  await flush();
  await toggle();
  assert.equal(visible.size, 0);
  await toggle();
  assert.deepEqual(visible, new Map([[1, 'workbench.view.extension.rocketbrain-query-panel']]));
});

test('desktop closes previously restored exclusive native panels', async () => {
  const { events } = createWorkbench('intellij', false, 1, [
    [1, '~remote.forwardedPorts'], [2, 'workbench.panel.chatSidebar'],
  ]);
  await flush();
  assert.deepEqual(events.filter(event => event[0] === 'hidden').slice(-2), [
    ['hidden', true, 'workbench.parts.panel'], ['hidden', true, 'workbench.parts.auxiliarybar'],
  ]);
});

test('the side rail connects each tool button directly to its native view or command', async () => {
  const { button, commands, events, menus, rail, root, documentListeners, javaTools, javaBottomTools, javaRightTools, databaseTools,
    statusItems } = createWorkbench();
  // The More list beside the bar: the tool windows that are not on a bar.
  const moreRows = () => {
    const menu = root.children.find(child => child.className.includes('rb-more-tool-windows-beside'));
    const rows = menu.children.map(row => row.attributes.get('aria-label'));
    documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
    return rows;
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const toolButton = label => label === 'Documentation' && !javaTools.hidden
    ? descendants(javaBottomTools).find(element => element.attributes.get('aria-label') === label)
    : button(label);
  const click = async label => {
    const target = toolButton(label);
    assert.ok(target, `visible ${label} tool button`);
    target.listeners.get('click')();
    await flush();
    await flush();
  };
  const pressed = label => toolButton(label).attributes.get('aria-pressed');
  await flush();
  await flush();
  assert.equal(rail.tag, 'nav');
  assert.equal(rail.attributes.get('aria-label'), 'Tool windows');
  assert.equal(javaTools.hidden, false);
  assert.equal(javaRightTools.hidden, false);
  assert.equal(databaseTools.hidden, true);
  assert.equal(statusItems.children[0]?.attributes.get('aria-label'), 'Navigation Bar');
  assert.equal(pressed('Project'), 'true');
  await click('Project');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  assert.equal(pressed('Project'), 'false');
  const beforeProject = events.length;
  await click('Project');
  assert.ok(events.slice(beforeProject).some(event =>
    event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain'));

  const panel = 'workbench.parts.panel';
  const targets = [
    ['Version Control', 'open-container', 'workbench.view.extension.rocketbrain-git-log', panel],
    ['Structure', 'open-view', 'outline', ['close-view', 'outline']],
    ['Run', 'open-container', 'workbench.view.extension.rocketbrain-java-run', panel],
    ['Commit', 'open-container', 'workbench.view.extension.rocketbrain-git-commit', 'workbench.parts.sidebar'],
    ['Find', 'open-view', 'rocketbrain.java.findResults', panel],
    ['Documentation', 'open-container', 'workbench.view.extension.rocketbrain-java-documentation', panel],
    ['Problems', 'open-view', 'workbench.panel.markers.view', panel],
    ['Terminal', 'open-view', 'terminal', panel],
  ];
  for (const [label, action, id, part] of targets) {
    await click(label);
    assert.deepEqual(events.at(-1), [action, id]);
    assert.equal(pressed(label), 'true', label);
    await click(label);
    assert.deepEqual(events.at(-1), Array.isArray(part) ? part : ['hidden', true, part]);
    assert.equal(pressed(label), 'false');
  }

  for (const [label, id] of [['Maven','workbench.view.extension.rocketbrain-maven-tools'],
    ['Gradle','workbench.view.extension.rocketbrain-gradle-tools']]) {
    await click(label);
    assert.deepEqual(events.at(-1), ['open-container', id]);
    assert.equal(pressed(label), 'true');
    await click(label);
    assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
    assert.equal(pressed(label), 'false');
  }
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(javaRightTools.hidden, true);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(javaRightTools.hidden, false);

  await click('More Tools');
  assert.deepEqual(moreRows(), ['Commit', 'Debug', 'Bookmarks', 'Coverage', 'Endpoints', 'Hierarchy', 'Learn', 'TODO']);
  await click('Database Mode');
  assert.equal(javaTools.hidden, true);
  assert.equal(javaRightTools.hidden, true);
  assert.equal(databaseTools.hidden, false);
  assert.ok(menus.some(({ id, item }) => id?.id === 'RocketbrainToolWindowsMenu' &&
    item.command?.title === 'Documentation'));
  assert.equal(pressed('Database Explorer'), 'true');
  await click('Database Explorer');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  await click('Database Explorer');
  assert.equal(pressed('Database Explorer'), 'true');
  await click('Database Output');
  assert.ok(events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-query-panel'));
  await click('Database Output');
  assert.deepEqual(events.at(-1), ['hidden', true, panel]);
  await click('Documentation');
  assert.deepEqual(events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain-db-documentation']);
  await click('Documentation');
  assert.deepEqual(events.at(-1), ['hidden', true, panel]);
  await click('Files');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
  await click('Files');
  assert.deepEqual(events.at(-1), ['open-view', 'rocketbrain.dbFiles']);
  await click('More Tools');
  assert.deepEqual(moreRows(), ['Commit', 'Agent Sessions', 'Find', 'Debug', 'Problems', 'Structure', 'Version Control',
    'Bookmarks', 'Coverage', 'Database Changes', 'Hierarchy', 'Learn', 'Run', 'Terminal']);
  assert.equal(descendants(databaseTools).some(item =>
    item.attributes.get('aria-label') === 'Agent Sessions'), false);
});

test('desktop filters native commands at startup and blocks their menus and quick access prefixes', async () => {
  const { commands, events, menuRegistry, quickAccess, startupCommands, root } = createWorkbench();
  await flush();
  assert.deepEqual(startupCommands, ['workbench.action.files.openFolder']);
  const menu = menuRegistry.getMenuItems('any');
  assert.equal(menu.length, 2);
  assert.equal(menu[0].command.id, 'workbench.action.files.openFolder');
  assert.equal(menu[0].alt, undefined);
  assert.equal(menu[1].submenu.id, 'LayoutControlMenu');
  for (const command of exclusiveNativeCommands) {
    await assert.rejects(commands.executeCommand(command), /not found/);
    assert.equal(events.some(event => event[1] === command), false);
  }
  for (const command of [
    'workbench.action.quickOpen', 'workbench.action.files.openFolder', 'workbench.action.openSettings',
    'workbench.action.terminal.toggleTerminal', 'workbench.action.openView',
    'workbench.action.configureLayout', 'workbench.action.customizeLayout',
    'rocketbrain.searchEverywhere', 'rocketbrain.desktop.checkForUpdates',
  ]) {
    await commands.executeCommand(command);
    if (command === 'workbench.action.openSettings') {
      assert.deepEqual(events.at(-1), ['command', 'rocketbrain.desktop.settingsDialog']);
      const dialog = root.querySelector('.rb-settings-backdrop');
      assert.ok(dialog);
      dialog.children[0].children[0].children[1].click();
    } else assert.deepEqual(events.at(-1), ['command', command]);
  }
  for (const value of ['>show commands', 'ext install Java', 'mcpr resource', '?']) {
    assert.equal(quickAccess.getQuickAccessProvider(value).prefix, '');
  }
  assert.equal(quickAccess.getQuickAccessProvider('view Terminal').prefix, 'view ');
  for (const value of ['#workspace symbol', '@reference', ':42']) {
    assert.equal(quickAccess.getQuickAccessProvider(value).prefix, value[0]);
  }
  assert.deepEqual(Array.from(quickAccess.getQuickAccessProviders(), item => item.prefix), ['', 'view ', '#', '@', ':']);
});

test('the native shell uses real actions and observes workspace and SQL context enablement', async () => {
  const { button, commands, events, header, menus, updateContext } = createWorkbench('datagrip', false, 1, [], {
    profileStorage: new Map([['rocketbrain.workbench.mainToolbar.v1', JSON.stringify({ database: ['Run SQL', 'Commit'] })]]) });
  assert.equal(button('Run SQL').disabled, true);
  updateContext('rocketbrain.sqlToolbarRunnable', true);
  assert.equal(button('Run SQL').disabled, false);
  const commit = header.children.flatMap(group => group.children).find(item => item.attributes.get('aria-label') === 'Commit');
  assert.equal(commit.disabled, true);
  updateContext('rocketbrain.sqlToolbarPendingTransaction', true);
  commit.listeners.get('click')();
  await flush();
  assert.ok(events.some(event => event[1] === 'rocketbrain.commit'));
  updateContext('isWorkspaceTrusted', false);
  assert.equal(button('Run SQL').disabled, true);
  updateContext('isWorkspaceTrusted', true);
  assert.equal(button('More Database Actions'), undefined, 'the title bar of DataGrip has no such button');

  button('Check for Updates').listeners.get('click')();
  await flush();
  assert.ok(!menus.some(({ item }) => item.command?.id === 'rocketbrain.java.setup'), 'the Java engine is inside the app and has nothing to set up');
  assert.ok(menus.some(({ id, item }) => id === 'help' && item.command?.id === 'rocketbrain.desktop.checkForUpdates'));
  assert.ok(menus.some(({ id, item }) => id === 'view' && item.title === 'Tool Windows'));
  assert.ok(menus.some(({ id, item }) => id === 'view' && item.title === 'Quick Switch Scheme'));
  assert.ok(menus.some(({ id, item }) => id?.id === 'RocketbrainQuickSwitchSchemeMenu' &&
    item.command?.id === 'rocketbrain.desktop.quickSwitchLayout' && item.command.title === 'Layout'));
  assert.ok(menus.some(({ id, item }) => id === 'main' && item.title?.original === 'Window' &&
    item.title.mnemonicTitle === '&&Window'));
  assert.ok(events.some(event => event[1] === 'rocketbrain.desktop.checkForUpdates'));
});

test('recent changes delivers a tracked working-tree pick as its own immutable comparison request', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    externalChanges: [{ id: 'captured-working-tree-choice', label: 'Unopened.java', detail: 'src/Unopened.java' }],
    history: { async getAll() { return []; } }
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  const picked = workbench.picker.items[0];
  assert.deepEqual([picked.label, picked.description, picked.detail], ['Unopened.java', 'Git Working Tree', 'src/Unopened.java']);
  workbench.picker.selectedItems = [picked];
  workbench.picker.accept();
  assert.deepEqual(workbench.events.at(-1), ['command', 'rocketbrain.desktop.compareRecentWorkingTreeChange', 'captured-working-tree-choice']);
});

test('central Firebird and ClickHouse General forms and CockroachDB TLS fields render in their intended tabs', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const adapter = { list: () => [], normalize: profile => structuredClone(profile),
    async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine,
        firebirdAdapter: adapter, clickhouseAdapter: adapter, cockroachAdapter: adapter });
      return { sessionId: 'provider-form-test', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'Firebird' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'firebird');
  assert.equal(button('General').classList.contains('rb-datasources-selected'), true);
  assert.equal(input('Driver').value, 'Firebird (Basic)');
  assert.equal(input('Host').value, '127.0.0.1');
  assert.equal(input('Port').value, '3050');
  assert.equal(input('Database').value, '');
  assert.equal(input('User').value, 'SYSDBA');
  assert.ok(input('Password'));
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('least-privilege database account')));
  button('SSH/SSL').click(); await flush();
  assert.equal(input('Host'), undefined);
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('Firebird SSH and TLS settings are unavailable')));
  button('Cancel').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'ClickHouse' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'clickhouse');
  assert.equal(input('Driver').value, 'ClickHouse');
  assert.equal(input('Host').value, '127.0.0.1');
  assert.equal(input('Port').value, '8123');
  assert.equal(input('Database').value, 'default');
  assert.equal(input('User').value, 'default');
  assert.ok(input('Password'));
  button('SSH/SSL').click(); await flush();
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('ClickHouse SSH and TLS settings are unavailable')));
  button('Cancel').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'CockroachDB' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'cockroach');
  button('SSH/SSL').click(); await flush();
  const tls = input('TLS');
  assert.ok(tls, 'CockroachDB TLS selector must be reachable');
  assert.equal(tls.value, 'loopback');
  tls.value = 'verify-full'; tls.listeners.get('change')(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.tlsMode, 'verify-full');
  assert.ok(input('Root CA file'), 'verified TLS must reveal its root CA field');
  button('Cancel').click(); await flush();
});

test('LocalDB setup shows a distinct named-instance form and keeps Test and Apply unavailable', async () => {
  const manager = { list: () => [], async test() { throw Error('unexpected Test'); },
    async save() { throw Error('unexpected Save'); }, async remove() {} };
  const adapter = { list: () => [], normalize: profile => structuredClone(profile),
    async test() { throw Error('LocalDB connection unavailable'); },
    async save() { throw Error('LocalDB connection unavailable'); }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, localDbAdapter: adapter });
      return { sessionId: 'localdb-setup-test', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.localDbInstances'() {
      return { available: true, instances: ['MSSQLLocalDB', 'ReviewedInstance'] };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { engine: 'Microsoft SQL Server LocalDB' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'localdb');
  assert.equal(input('Instance').value, 'MSSQLLocalDB');
  assert.equal(input('Authentication').value, 'windows');
  assert.equal(input('Host'), undefined);
  assert.equal(input('Port'), undefined);
  assert.equal(input('URL').value, '');
  assert.equal(input('URL').readOnly, true);
  assert.equal(button('Test Connection').disabled, true);
  assert.equal(button('Apply').disabled, true);
  assert.equal(button('OK').disabled, true);
  button('Find instances').click(); await flush(); await flush();
  assert.equal(input('Instance').tag, 'select');
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('2 local instances found')));
  button('URL only').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'url-only');
  assert.notEqual(input('URL').readOnly, true);
  assert.equal(input('Instance'), undefined);
  button('Cancel').click(); await flush();
  assert.equal(manager.list().length, 0);
});

test('IntelliJ Home export routes open the observed dialogs and empty HTML export closes cleanly', async () => {
  const workbench = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = selector => workbench.root.querySelector(selector)?.children[0];
  const button = (root, label) => descendants(root).find(child => child.tag === 'button' && child.textContent === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.exportFilesToHtml');
  const html = dialog('.rb-html-export-backdrop');
  assert.equal(html.attributes.get('aria-label'), 'Export to HTML');
  assert.deepEqual(descendants(html).filter(child => child.tag === 'input' && child.type === 'radio')
    .map(child => [child.value, child.disabled]),
  [['file', true], ['selection', true], ['directory', true]]);
  assert.deepEqual(descendants(html).filter(child => child.tag === 'input' && child.type === 'checkbox')
    .map(child => child.parentElement.children[1].textContent),
  ['Include subdirectories', 'Show line numbers', 'Generate hyperlinks to classes',
    'Open generated HTML in browser']);
  button(html, 'Export').click(); await flush();
  assert.equal(dialog('.rb-html-export-backdrop'), undefined,
    'the original empty Home closes without generating a file');

  await workbench.commands.executeCommand('rocketbrain.desktop.exportProjectToEclipse');
  const eclipse = dialog('.rb-eclipse-export-backdrop');
  assert.equal(eclipse.attributes.get('aria-label'), 'Export to Eclipse');
  assert.match(descendants(eclipse).find(child => child.className === 'rb-eclipse-export-message').textContent,
    /Modules cannot be exported/);
  button(eclipse, 'OK').click();
  assert.equal(dialog('.rb-eclipse-export-backdrop'), undefined);

  const project = createWorkbench('intellij', false, 1, [],
    { workspaceFolders: [{ uri: { scheme: 'file', path: '/project' } }] });
  const projectFile = project.menuRegistry.getMenuItems('file').filter(item =>
    !item.when || item.when.evaluate({ getValue: key => project.contextValue(key) }));
  const projectExport = projectFile.find(item => item.title === 'Export' && item.submenu);
  assert.deepEqual(project.menuRegistry.getMenuItems(projectExport.submenu).map(item => item.command?.id),
    ['rocketbrain.desktop.exportFilesToHtml', 'rocketbrain.desktop.exportProjectToEclipse'],
    'the recorded File > Export rows run the same export routes after a Java project opens');
  await project.commands.executeCommand('rocketbrain.desktop.exportProjectToEclipse');
  const projectEclipse = project.root.querySelector('.rb-eclipse-export-backdrop').children[0];
  assert.match(descendants(projectEclipse).find(child => child.className === 'rb-eclipse-export-message').textContent,
    /not available yet/,
    'a project must not be told it has no content roots when conversion is unimplemented');
  const database = createWorkbench('datagrip', false, 1);
  const databaseFile = database.menuRegistry.getMenuItems('file').filter(item =>
    !item.when || item.when.evaluate({ getValue: key => database.contextValue(key) }));
  const databaseExport = databaseFile.find(item => item.title === 'Export' && item.submenu);
  assert.deepEqual(database.menuRegistry.getMenuItems(databaseExport.submenu).map(item => item.command?.title),
    ['Files or Selection to HTML…'], 'DataGrip File > Export has only the recorded HTML row');
});

test('HTML export from a Java editor writes escaped static output without replacing existing files', async () => {
  const writes = [], folders = [], external = [];
  const model = { uri: { scheme: 'file', path: '/project/Main.java' },
    getFullModelRange: () => ({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 26 }),
    getValue: () => '<script>alert(1)</script>' };
  const editor = { getModel: () => model, getSelection: () => ({ isEmpty: () => true }),
    _getViewModel: () => ({ getRichTextToCopy: () => ({ html: '<span>RICH_ONLY</span>' }) }) };
  const files = { models: [], onDidResolve: () => ({dispose(){}}), onDidChangeDirty: () => ({dispose(){}}),
    onDidSave: () => ({dispose(){}}), onDidRevert: () => ({dispose(){}}),
    onDidRemove: () => ({dispose(){}}), onDidSaveError: () => ({dispose(){}}) };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: editor,
    textFileService: { files, async create(operations) { writes.push(...operations); } },
    fileService: { onDidFilesChange: () => ({dispose(){}}),
      async createFolder(folder) { folders.push(folder); } },
    nativeHostService: {windowId: 1, async getWindows() {return [];},
      async openExternal(uri) {external.push(uri); return true;} } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.exportFilesToHtml');
  const dialog = workbench.root.querySelector('.rb-html-export-backdrop').children[0];
  const output = descendants(dialog).find(child => child.attributes.get('aria-label') === 'Output directory');
  output.value = '/export';
  const lines = descendants(dialog).find(child => child.tag === 'input' && child.type === 'checkbox' &&
    child.parentElement.children[1].textContent === 'Show line numbers');
  lines.checked = true;
  const browser = descendants(dialog).find(child => child.tag === 'input' && child.type === 'checkbox' &&
    child.parentElement.children[1].textContent === 'Open generated HTML in browser');
  browser.checked = true;
  descendants(dialog).find(child => child.tag === 'button' && child.textContent === 'Export').click();
  await flush(); await flush();
  assert.equal(folders.length, 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].resource.path, '/export/Main.java.html');
  assert.equal(writes[0].options.overwrite, false);
  assert.match(writes[0].value, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(writes[0].value, /counter\(line\)/);
  assert.match(writes[0].value, /class="rb-html-line"/);
  assert.doesNotMatch(writes[0].value, /RICH_ONLY/,
    'numbered export uses explicit lines even when the editor offers rich HTML');
  assert.equal(external.length, 1);
  assert.ok(external[0].endsWith('/Main.java.html'), 'the generated HTML is sent to the system opener');
  assert.equal(workbench.root.querySelector('.rb-html-export-backdrop'), undefined);
});

test('HTML export reports a browser open failure after saving the file', async () => {
  const writes = [], errors = [];
  const model = { uri: { scheme: 'file', path: '/project/Main.java' },
    getFullModelRange: () => ({}), getValue: () => 'class Main {}' };
  const editor = { getModel: () => model, getSelection: () => ({ isEmpty: () => true }),
    _getViewModel: () => null };
  const files = { models: [], onDidResolve: () => ({dispose(){}}),
    onDidChangeDirty: () => ({dispose(){}}), onDidSave: () => ({dispose(){}}),
    onDidRevert: () => ({dispose(){}}), onDidRemove: () => ({dispose(){}}),
    onDidSaveError: () => ({dispose(){}}) };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: editor,
    textFileService: { files, async create(operations) { writes.push(...operations); } },
    fileService: { onDidFilesChange: () => ({dispose(){}}), async createFolder() {} },
    notificationService: { error: text => errors.push(String(text)), info() {}, warn() {} },
    nativeHostService: { windowId: 1, async getWindows() { return []; },
      async openExternal() { throw new Error('browser unavailable'); } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.exportFilesToHtml');
  const dialog = workbench.root.querySelector('.rb-html-export-backdrop').children[0];
  descendants(dialog).find(child => child.attributes.get('aria-label') === 'Output directory').value = '/export';
  descendants(dialog).find(child => child.tag === 'input' && child.type === 'checkbox' &&
    child.parentElement.children[1].textContent === 'Open generated HTML in browser').checked = true;
  descendants(dialog).find(child => child.tag === 'button' && child.textContent === 'Export').click();
  await flush(); await flush();
  assert.equal(writes.length, 1);
  assert.equal(workbench.root.querySelector('.rb-html-export-backdrop'), undefined);
  assert.match(errors.join('\n'), /HTML was exported, but the browser could not be opened/);
});

test('SQL execution Settings Escape is captured before workbench shortcuts and discards the draft', async () => {
  const key = 'rocketbrain.database.executeCaretInside';
  const saved = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService: {
    keys: () => ({ default: [key] }),
    inspect: setting => setting === key ? { defaultValue: 'Ask what to execute' } : {},
    getValue: setting => setting === key ? 'Ask what to execute' : undefined,
    async updateValue(setting, value) { saved.push([setting, value]); },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' });
  const select = descendants(dialog()).find(child => child.attributes.get('aria-label') ===
    'When caret inside statement execute:');
  const search = descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Search settings');
  select.value = 'Smallest statement'; select.listeners.get('change')();
  let prevented = 0, stopped = 0;
  const keydown = workbench.windowListeners.get('keydown');
  const escape = target => keydown({ key: 'Escape', target,
    preventDefault() { prevented++; }, stopImmediatePropagation() { stopped++; } });
  escape(workbench.root.ownerDocument.createElement('button'));
  assert.ok(dialog(), 'a target outside this workbench must not close Settings');
  const nested = workbench.root.ownerDocument.createElement('div');
  workbench.root.querySelector('.rb-settings-backdrop').append(nested);
  escape(search);
  assert.ok(dialog(), 'a nested Settings popup owns its first Escape');
  nested.remove();
  select.focus();
  escape(select);
  assert.ok(dialog(), 'the first Escape leaves the query policy chooser and Settings open');
  assert.equal(workbench.root.ownerDocument.activeElement, select);
  escape(select);
  assert.ok(dialog(), 'the second Escape closes only the query policy chooser');
  assert.equal(workbench.root.ownerDocument.activeElement, search);
  escape(search);
  assert.equal(dialog(), undefined, 'the third Escape closes Settings');
  assert.deepEqual(saved, [], 'Escape discards the staged setting');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' });
  const opener = workbench.root;
  opener.focus();
  escape(opener);
  assert.equal(dialog(), undefined, 'Escape immediately after opening closes the topmost modal');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' });
  opener.focus();
  await new Promise(resolve => setTimeout(resolve, 100));
  // The originals open Settings with the focus on the selected tree row.
  assert.ok(workbench.root.ownerDocument.activeElement === descendants(dialog()).find(child =>
    child.attributes.get('role') === 'treeitem' && child.attributes.get('aria-selected') === 'true'),
    'focus restored to Settings after the opener tries to reclaim it');
  descendants(dialog()).find(child => child.tag === 'button' && child.textContent === 'Cancel').click();
  assert.equal(prevented, 4);
  assert.equal(stopped, 4);
});

test('the editor and right tool windows lay out up to the right tool window bar', async () => {
  const calls = [];
  const containers = new Map();
  const part = id => {
    containers.set(id, { style: { paddingRight: '' } });
    return { layout(width, height, top, left) { calls.push([id, width, height, top, left]); }, getContainer: () => containers.get(id) };
  };
  const parts = new Map(['editor', 'auxiliarybar', 'panel'].map(id => ['workbench.parts.' + id, part(id)]));
  const workbench = createWorkbench('intellij', false, 1, [], { layout: { parts, mainContainerDimension: { width: 1400 } } });
  await flush();
  const bar = workbench.javaRightTools;
  bar.offsetWidth = 42;
  bar.hidden = false;
  // The right tool window ends at the window edge, under the bar; the editor beside it does not.
  parts.get('workbench.parts.auxiliarybar').layout(292, 776, 0, 1108);
  parts.get('workbench.parts.editor').layout(608, 480, 0, 492);
  // The part element keeps the grid's width, so its header is padded clear of the bar too.
  assert.equal(containers.get('auxiliarybar').style.paddingRight, '42px');
  assert.equal(containers.get('editor').style.paddingRight, '');
  // With the right tool window closed the editor reaches the edge; with the bar hidden it keeps its width.
  parts.get('workbench.parts.editor').layout(908, 480, 0, 492);
  bar.hidden = true;
  parts.get('workbench.parts.editor').layout(908, 480, 0, 492);
  assert.deepEqual(calls, [['auxiliarybar', 250, 776, 0, 1108], ['editor', 608, 480, 0, 492],
    ['editor', 866, 480, 0, 492], ['editor', 908, 480, 0, 492]]);
  assert.equal(containers.get('editor').style.paddingRight, '');
  workbench.dispose();
  assert.equal(containers.get('auxiliarybar').style.paddingRight, '');
  parts.get('workbench.parts.auxiliarybar').layout(292, 776, 0, 1108);
  assert.deepEqual(calls.at(-1), ['auxiliarybar', 292, 776, 0, 1108]);
});


test('confirmations use the in-window dialog by default, as IntelliJ draws its own dialogs', () => {
  const workbench = createWorkbench('database');
  // The registration runs in its own realm, so compare plain copies.
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.configurationDefaults)),
    [{ overrides: { 'window.dialogStyle': 'custom', 'workbench.tree.expandMode': 'doubleClick',
      'workbench.list.openMode': 'doubleClick', 'workbench.editor.enablePreview': false, 'editor.bracketPairColorization.enabled': false, 'diffEditor.hideUnchangedRegions.contextLineCount': 4, 'diffEditor.useInlineViewWhenSpaceIsLimited': false,
      'editor.acceptSuggestionOnCommitCharacter': false, 'breadcrumbs.filePath': 'off', 'editor.foldingImportsByDefault': true, 'editor.minimap.enabled': false, 'terminal.integrated.tabs.enabled': false, 'editor.wordWrapColumn': 120, 'editor.rulers': [120],
      'window.confirmBeforeClose': 'keyboardOnly' } }]);
});

test('Database Explorer has the toolbar of DataGrip, in its order', () => {
  const workbench = createWorkbench('database');
  const rows = workbench.menus.filter(row => row.id === 'view-title').map(row => row.item);
  assert.deepEqual(rows.map(item => [item.command.title, item.command.id, item.command.icon?.id ?? null]), [
    ['New', 'rocketbrain.db.explorer.newObject', 'add'], ['Data Sources…', 'rocketbrain.desktop.dataSourcesDialog', 'database'],
    ['Refresh', 'rocketbrain.db.tree.refresh', 'refresh'], ['Deactivate', 'rocketbrain.db.explorer.disconnectSource', 'debug-disconnect'],
    ['Jump to Query Console…', 'rocketbrain.connections.selectSourceConsole', 'terminal'], ['Edit Data', 'rocketbrain.db.tree.editData', 'table'],
    ['DDL', 'rocketbrain.db.tree.goToDdl', null], ['Compare Schema Structure', 'rocketbrain.desktop.compareSchemaStructure', 'diff'],
    ['View Options', 'rocketbrain.schemaCatalog.viewOptions', 'eye']]);
  assert.deepEqual(rows.map(item => [item.group, item.order]), rows.map((_item, order) => ['navigation', order]));
  // Without a selected row only New, Data Sources… and View Options can be pressed.
  const needs = (item, name) => JSON.stringify(item.command.precondition ?? null).includes(name);
  assert.deepEqual(rows.map(item => ['databaseRowSelected', 'connections.sourceSelected', 'databaseTreePlace'].find(name => needs(item, `rocketbrain.${name}`)) ?? ''),
    ['', '', 'databaseRowSelected', 'connections.sourceSelected', 'connections.sourceSelected', 'databaseTreePlace', 'databaseTreePlace', '', '']);
});
