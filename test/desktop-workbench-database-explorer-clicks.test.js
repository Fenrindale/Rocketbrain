'use strict';

// Clicks in Database Explorer that the workbench turns into DataGrip's actions.
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('a double-click on a data source only opens and closes its row, connected or not', async () => {
  const run = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: Object.fromEntries(['rocketbrain.db.explorer.connectSource', 'rocketbrain.connections.connect', 'rocketbrain.openSelectedTable']
    .map(id => [id, () => run.push(id)])) });
  await flush();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  // A row holds the given parts; the workbench asks for each part with its own selector.
  const row = parts => ({ getAttribute: key => key === 'aria-selected' ? 'true' : null, querySelector: query => parts.some(part => query.includes(part)) ? {} : null });
  for (const parts of [['.codicon-database'], ['.codicon-database', '.monaco-tl-twistie.collapsible']]) {
    const target = row(parts), second = { button: 0, detail: 2, target: { closest: selector => selector === '.monaco-list-row' ? target : null } };
    workbench.root.listeners.get('click')(second);
    workbench.root.listeners.get('dblclick')(second);
    await flush();
    assert.equal(second.isHandledByList, undefined, 'the tree opens or closes the row');
  }
  assert.deepEqual(run, []);
});

test('a double-click opens a Database Explorer table without expanding its row, as in DataGrip', async () => {
  const opened = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.openSelectedTable': () => opened.push('table') },
  });
  await flush();
  // Trees expand on a double-click like IntelliJ IDEA and DataGrip.
  assert.equal(workbench.configurationDefaults[0].overrides['workbench.tree.expandMode'], 'doubleClick');
  // Files and other rows that open something open on a double-click too.
  assert.equal(workbench.configurationDefaults[0].overrides['workbench.list.openMode'], 'doubleClick');
  // An opened file gets an ordinary tab, as Enable preview tab is off in IntelliJ IDEA and DataGrip.
  assert.equal(workbench.configurationDefaults[0].overrides['workbench.editor.enablePreview'], false);
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', true);
  const row = parts => ({ getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: query => parts.some(part => query.includes(part)) ? {} : null });
  const at = target => ({ closest: selector => selector === '.monaco-list-row' ? target : null });
  const click = workbench.root.listeners.get('click');
  const first = { button: 0, detail: 1, target: at(row(['.codicon-table'])) };
  const second = { button: 0, detail: 2, target: at(row(['.codicon-table'])) };
  click(first);
  click(second);
  assert.equal(first.isHandledByList, undefined, 'the first click selects the row as usual');
  assert.equal(second.isHandledByList, true, 'the tree does not toggle the table row');
  workbench.root.listeners.get('dblclick')({ button: 0, target: second.target });
  await flush();
  assert.deepEqual(opened, ['table']);
  // Other rows still expand on the second click.
  const folder = { button: 0, detail: 2, target: at(row(['.codicon-folder'])) };
  click(folder);
  assert.equal(folder.isHandledByList, undefined);
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', false);
  const unopenable = { button: 0, detail: 2, target: at(row(['.codicon-table'])) };
  click(unopenable);
  assert.equal(unopenable.isHandledByList, undefined);
  // The key follows the first click by way of the extension. A second click that is quicker than that goes by what the row says of itself.
  for (const [kind, opens] of [['rocketbrain.table', true], ['rocketbrain.viewReadOnly', true], ['rocketbrain.jdbcObjectTable', true], ['rocketbrain.sqliteObject', true], ['rocketbrain.ddlObject', false], ['rocketbrain.catalogObject', false], ['', false]]) {
    const quick = { button: 0, detail: 2, target: at({ ...row(['.codicon-table']), dataset: { rocketbrainContext: kind } }) }, before = opened.length;
    click(quick); workbench.root.listeners.get('dblclick')({ button: 0, target: quick.target }); await flush();
    assert.deepEqual([quick.isHandledByList, opened.length - before], opens ? [true, 1] : [undefined, 0], kind);
  }
});

test('the window of New > Schema names the data source it belongs to', async () => {
  const workbench = createWorkbench('datagrip'), titleOf = async request => {
    const pending = workbench.commands.executeCommand('rocketbrain.desktop.createDatabaseObjectDialog', { schema: 'app', provider: 'mysql/mariadb', ...request }); await flush();
    const dialog = workbench.root.querySelector('.rb-create-db-backdrop').children[0], all = element => [element, ...element.children.flatMap(all)], { textContent } = all(dialog).find(({ tag }) => tag === 'h2');
    dialog.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); await pending; return textContent;
  };
  assert.deepEqual([await titleOf({ kind: 'schema', source: 'Books' }), await titleOf({ kind: 'schema' })], ['Create Schema [Books]', 'Create Schema']);
});
