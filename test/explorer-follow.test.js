'use strict';

// Autoscroll from Editor and Show Query Console Toolbar, two rows of Options of Database Explorer (docs/desktop-06010-tool-windows.md).
const test = require('node:test'), assert = require('node:assert/strict'), { EventEmitter } = require('node:events');
const { EDITOR, FOLLOWS, TOGGLES, TOOLBAR, registerExplorerFollow } = require('../src/db/explorer-follow');

const pause = ms => new Promise(done => setTimeout(done, ms));
function host({ kept, visible = true, caret, trusted = true } = {}) {
  const books = { kind: 'h2-profile', profileId: 'books', label: 'Books' }, shop = { kind: 'profile', profileId: 'shop', label: 'Shop' };
  const orders = { kind: 'h2-object', label: 'ORDERS', parent: books, objectTarget: { object: { schema: 'PUBLIC', name: 'ORDERS', kind: 'table' } } }, events = new EventEmitter(), on = name => listener => { events.on(name, listener); return { dispose: () => events.off(name, listener) }; };
  const at = { visible, front: books, caret, chosen: [], table: undefined }, memory = new Map(kept ? [['rocketbrain.database.explorerOptions.v1', kept]] : []), keys = {}, revealed = [], asked = [], commands = new Map();
  const database = { frontTable: () => at.table, isDatabaseExplorerVisible: () => at.visible, onDidShowDatabaseExplorer: on('shown'), selectedDatabaseExplorerItems: () => at.chosen,
    revealDatabaseTreeItem: async (row, options) => { revealed.push([row.label, options]); at.chosen = [row]; return true; } };
  const rows = { idOf: row => { for (let one = row; one; one = one.parent) if (one.profileId) return one.profileId; }, object: async (id, object) => { asked.push([id, object]); return object.name === 'ORDERS' ? orders : undefined; }, ofEditor: async () => at.front };
  const vscode = { workspace: { isTrusted: trusted }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, key, value) => { if (id === 'setContext') keys[key] = value; } },
    window: { activeTextEditor: { document: { languageId: 'sql', uri: { scheme: 'file', path: '/console.sql' } } }, showErrorMessage: async text => { revealed.push(text); }, tabGroups: { onDidChangeTabs: on('tabs'), onDidChangeTabGroups: on('groups') }, onDidChangeActiveTextEditor: on('editor'), onDidChangeTextEditorSelection: on('caret') } };
  const follow = registerExplorerFollow(vscode, { memory: { get: key => memory.get(key), update: async (key, value) => { memory.set(key, value); } }, database, rows, underCaret: async () => at.caret, later: 5 });
  return { at, books, shop, orders, memory, keys, revealed, asked, commands, events, follow, vscode, press: id => commands.get(id)() };
}
const names = revealed => revealed.splice(0).map(([label]) => label);

test('Autoscroll from Editor is off at first, chooses at once when it goes on, and is kept', async t => {
  const h = host(); t.after(() => h.follow.dispose());
  assert.deepEqual([h.keys[FOLLOWS], h.keys[TOOLBAR], h.keys[EDITOR]], [false, true, true]);
  h.events.emit('editor'); await pause(25); assert.deepEqual(h.revealed, []);
  assert.equal(await h.press(TOGGLES.follows), true); assert.deepEqual(h.revealed.splice(0), [['Books', { focus: false }]], 'the focus stays in the editor'); assert.equal(h.keys[FOLLOWS], true);
  h.at.front = h.shop; h.events.emit('editor'); h.events.emit('tabs'); await pause(25); assert.deepEqual(names(h.revealed), ['Shop'], 'several events choose once');
  h.events.emit('tabs'); await pause(25); assert.deepEqual(h.revealed, [], 'the chosen row is not chosen again');
  assert.deepEqual([...h.memory.values()], [{ follows: true, toolbar: true }]);
  const again = host({ kept: h.memory.values().next().value }); t.after(() => again.follow.dispose()); await pause(25); assert.deepEqual(names(again.revealed), ['Books'], 'the next window goes on with it');
  assert.equal(await h.press(TOGGLES.follows), false); h.at.front = h.books; h.events.emit('editor'); await pause(25); assert.deepEqual(h.revealed, []);
});

test('the name at the caret of a console comes before its data source, and a row below the source stays chosen', async t => {
  const h = host({ kept: { follows: true }, caret: { target: { kind: 'table', schema: 'PUBLIC', name: 'ORDERS' }, source: { id: 'books' } } }); t.after(() => h.follow.dispose());
  await pause(25); assert.deepEqual(names(h.revealed), ['ORDERS']); assert.deepEqual(h.asked.splice(0), [['books', { schema: 'PUBLIC', name: 'ORDERS', kind: 'table' }]]);
  h.at.caret = undefined; h.events.emit('caret', { textEditor: { document: { languageId: 'sql' } } }); await pause(25); assert.deepEqual(h.revealed, [], 'ORDERS is below Books already');
  h.at.chosen = [h.shop]; h.at.caret = { target: { kind: 'column', schema: 'PUBLIC', table: 'RECENT', tableKind: 'view', name: 'ID' }, source: { id: 'books' } }; h.events.emit('caret', { textEditor: { document: { languageId: 'sql' } } }); await pause(25);
  assert.deepEqual(h.asked.splice(0), [['books', { schema: 'PUBLIC', name: 'RECENT', kind: 'view' }]]); assert.deepEqual(names(h.revealed), ['Books'], 'a table the tree does not show leaves its data source');
  h.events.emit('caret', { textEditor: { document: { languageId: 'java' } } }); await pause(25); assert.deepEqual(h.asked, []);
  // The data of a table has no caret of SQL.
  h.at.table = { sourceId: 'books' }; h.at.chosen = []; h.at.front = h.orders; h.events.emit('tabs'); await pause(25); assert.deepEqual([h.asked, names(h.revealed)], [[], ['ORDERS']]);
});

test('nothing is chosen while Database Explorer is hidden, in a workspace without trust, or for an editor of something else', async t => {
  const h = host({ kept: { follows: true }, visible: false }); t.after(() => h.follow.dispose());
  await pause(25); assert.deepEqual(h.revealed, []); h.at.visible = true; h.events.emit('shown'); await pause(25); assert.deepEqual(names(h.revealed), ['Books'], 'it catches up when it is shown');
  h.at.front = undefined; h.events.emit('editor'); await pause(25); assert.deepEqual([h.revealed, h.at.chosen], [[], [h.books]]);
  const other = host({ kept: { follows: true }, trusted: false }); t.after(() => other.follow.dispose()); await pause(25); assert.deepEqual(other.revealed, []);
});

test('the row of the toolbar is there for an editor of a database only, and its choice is kept', async t => {
  const h = host(); t.after(() => h.follow.dispose());
  assert.equal(await h.press(TOGGLES.toolbar), false); assert.deepEqual([h.keys[TOOLBAR], h.memory.values().next().value], [false, { follows: false, toolbar: false }]);
  h.vscode.window.activeTextEditor = { document: { languageId: 'java', uri: { scheme: 'file', path: '/A.java' } } }; h.events.emit('editor'); assert.equal(h.keys[EDITOR], false);
  h.vscode.window.activeTextEditor = undefined; h.at.table = { sourceId: 'books' }; h.events.emit('tabs'); assert.equal(h.keys[EDITOR], true);
  h.at.table = undefined; h.vscode.window.tabGroups.activeTabGroup = { activeTab: { input: { uri: { scheme: 'rocketbrain-object-source', path: '/Database/Books/PUBLIC/tables/ORDERS', query: 'rbDdlProfile=Books', toString: () => 'ORDERS' } } } }; h.events.emit('groups'); assert.equal(h.keys[EDITOR], true, 'a definition is one too');
  h.vscode.window.tabGroups.activeTabGroup = undefined; h.events.emit('groups'); assert.equal(h.keys[EDITOR], false);
  h.follow.dispose(); assert.equal(h.commands.size, 0); assert.ok(['editor', 'tabs', 'groups', 'caret', 'shown'].every(name => h.events.listenerCount(name) === 0));
});
