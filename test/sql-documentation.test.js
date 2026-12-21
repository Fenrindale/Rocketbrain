'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlDocumentation, VIEW_ID, COMMANDS } = require('../src/db/sql-documentation-vscode');

function host(dependencies) {
  const calls = [], commands = new Map(), listeners = {};
  const document = { uri: { scheme: 'file', path: '/project/query.sql', toString: () => 'file:///project/query.sql' },
    languageId: 'sql', version: 1, isClosed: false, getText: () => 'SELECT people.id FROM people;',
    offsetAt: position => position.character };
  const editor = { document, selection: { active: { line: 0, character: 14 } } };
  const posted = [], webview = { html: '', async postMessage(message) { posted.push(message); }, onDidReceiveMessage(listener) { listeners.message = listener; return { dispose() {} }; } };
  const view = { webview, onDidDispose() { return { dispose() {} }; } };
  let provider;
  const settings = { documentationAutoUpdate: false };
  const context = new Map();
  const vscode = { Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    ConfigurationTarget: { Global: 1 },
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    window: { activeTextEditor: editor, visibleTextEditors: [editor],
      registerWebviewViewProvider(id, value) { assert.equal(id, VIEW_ID); provider = value; return { dispose() {} }; },
      onDidChangeTextEditorSelection(listener) { listeners.selection = listener; return { dispose() {} }; },
      async showTextDocument(value, options) { calls.push(['source', value, options]); },
      showInformationMessage(message) { calls.push(['message', message]); } },
    workspace: { isTrusted: true,
      getConfiguration(section) { assert.equal(section, 'rocketbrain.database'); return {
        get: (key, usual) => settings[key] ?? usual,
        async update(key, value, target) { assert.equal(key, 'documentationAutoUpdate'); assert.equal(target, 1);
          settings[key] = value; calls.push(['follow', value]); }
      }; },
      onDidChangeConfiguration(listener) { listeners.configuration = listener; return { dispose() {} }; },
      async openTextDocument(uri) { assert.equal(uri, document.uri); return document; } },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, key, value) { if (id === 'setContext') { context.set(key, value); return; } calls.push(key === undefined ? ['command', id] : ['command', id, key]);
        if (id === VIEW_ID + '.focus') provider.resolveWebviewView(view); }
    } };
  const reads = [];
  const controller = registerSqlDocumentation(vscode, { documentationAt(doc, position) {
    assert.equal(doc, document); reads.push(position.character);
    return position.character === 14 ? 'id <script>alert(1)</script>' : 'people table';
  } }, dependencies);
  return { controller, vscode, editor, document, view, posted, commands, calls, reads, listeners, context, settings, message: value => listeners.message(value) };
}

test('SQL Documentation opens a safe bottom view with history, pinned tab and source navigation', async () => {
  const h = host();
  try {
    assert.equal(await h.commands.get(COMMANDS.open)(), true);
    assert.match(h.view.webview.html, /id &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(h.view.webview.html, /<script>alert\(1\)<\/script>/);
    assert.equal(h.controller.snapshot().history, 1);
    h.editor.selection.active = { line: 0, character: 8 };
    await h.commands.get(COMMANDS.open)();
    assert.equal(h.controller.snapshot().history, 2);
    assert.match(h.view.webview.html, /people table/);
    assert.equal(h.controller.back(), true);
    assert.match(h.view.webview.html, /id &lt;script&gt;/);
    assert.equal(h.controller.forward(), true);
    assert.equal(await h.controller.source(), true);
    assert.equal(h.calls.find(call => call[0] === 'source')[1], h.document);
    h.document.version++;
    assert.equal(await h.controller.source(), false);
    assert.equal(h.calls.some(call => call[0] === 'message' && /source changed/.test(call[1])), true);
    assert.equal(h.controller.pin(), true);
    assert.equal(h.controller.snapshot().pins, 1);
    h.message({ action: 'select-pin', id: 2 });
    assert.equal(h.controller.snapshot().selectedPin, 2);
    h.message({ action: 'close-pin', id: 2 });
    assert.equal(h.controller.snapshot().pins, 0);
    await h.controller.closeAll();
    assert.equal(h.controller.snapshot().history, 0);
    assert.match(h.view.webview.html, /Place the caret on a SQL symbol/);
    assert.equal(await h.controller.source(), false);
    assert.equal(h.calls.some(call => call[1] === 'workbench.action.closePanel'), false);
  } finally { h.controller.dispose(); }
});

test('Database Explorer documentation binds the selected live object and rejects changed metadata', async () => {
  const table = { name: 'people', kind: 'table', columns: [
    { name: '<id>', type: 'INT', nullable: false }, { name: 'description', type: 'TEXT', nullable: true }
  ], indexes: [] };
  const state = { epoch: 7, table };
  const selected = { id: 'people-node', kind: 'table', table: { name: 'people', kind: 'table' },
    catalogConnection: 'connection-1', catalogEpoch: state.epoch, catalogDatabase: 'app',
    catalogProfileId: 'saved', catalogProfileRevision: 3,
    catalogTableFingerprint: JSON.stringify(table) };
  const database = { selectedDatabaseExplorerItem: () => selected,
    liveCatalogIdentity: () => ({ connection: 'connection-1', epoch: state.epoch, database: 'app' }),
    liveCatalogSnapshot: () => ({ database: 'app', refresh: { staleObjects: [] } }),
    activeConnectionProfile: () => ({ id: 'saved' }), schema: () => [structuredClone(state.table)] };
  const dbConnections = { list: () => [{ id: 'saved', revision: 3, profile: { database: 'app' } }] };
  const h = host({ database, dbConnections });
  try {
    assert.equal(await h.commands.get(COMMANDS.explorer)(), true);
    assert.match(h.view.webview.html, /&lt;id&gt;/);
    assert.doesNotMatch(h.view.webview.html, /<id>/);
    await h.controller.source();
    assert.ok(h.calls.some(call => call[0] === 'command' && call[1] === 'rocketbrain.db.openObjectSource'));
    const previous = h.controller.snapshot().history;
    state.table.columns[0].type = 'BIGINT';
    assert.equal(await h.commands.get(COMMANDS.explorer)(), false);
    assert.equal(h.controller.snapshot().history, previous);
    await assert.rejects(h.controller.source(), /changed/);
  } finally { h.controller.dispose(); }
});

test('grid documentation displays captured cell text safely and has no source action', async () => {
  const h = host();
  try {
    const input = { resultId: 11, revision: 4, rowNumber: 3, column: 1,
      columnName: 'detail', sourceLabel: 'MySQL test', value: '<img src=x onerror=alert(1)>' };
    assert.equal(await h.commands.get(COMMANDS.grid)(input), true);
    assert.match(h.view.webview.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(h.view.webview.html, /<img src=x/);
    assert.equal(await h.controller.source(), false);
    assert.equal(h.controller.snapshot().history, 1);
    assert.equal(await h.commands.get(COMMANDS.grid)({ ...input, column: -1 }), false);
    assert.equal(h.controller.snapshot().history, 1);
  } finally { h.controller.dispose(); }
});

test('grid documentation shows the cells of the value popup under the range of their rows and columns', async () => {
  const h = host();
  try {
    const input = { resultId: 11, revision: 4, rowNumber: 1, column: 1, columnName: 'label', sourceLabel: 'crate', value: 'edited',
      view: { range: '[1x2..2x2]', regular: { head: ['label'], rows: [['edited'], ['<b>fresh</b>']] },
        transposed: { head: ['Column', 'Value (1)', 'Value (2)'], rows: [['id', '1', '2'], ['label', 'edited', '<b>fresh</b>']] }, mode: 'regular' } };
    assert.equal(await h.commands.get(COMMANDS.grid)(input), true);
    const html = h.view.webview.html;
    assert.match(html, /<button role="tab" data-action="select-current" aria-selected="true">\* \[1x2\.\.2x2\]<\/button>/);
    assert.match(html, /<a href="#" data-grid-mode>Transposed mode<\/a>/);
    assert.match(html, /<div data-grid-form="regular"><table><thead><tr><th>label<\/th><\/tr><\/thead><tbody><tr><td>edited<\/td><\/tr><tr><td>&lt;b&gt;fresh&lt;\/b&gt;<\/td><\/tr>/);
    assert.match(html, /<div data-grid-form="transposed" hidden><table><thead><tr><th>Column<\/th><th>Value \(1\)<\/th><th>Value \(2\)<\/th>/);
    // One cell keeps its value as a block; the transposed form opens first when the popup was left in it.
    assert.equal(await h.commands.get(COMMANDS.grid)({ ...input, view: { ...input.view, range: '[1x2]', single: 'edited',
      regular: { head: ['label'], rows: [['edited']] }, mode: 'transposed' } }), true);
    assert.match(h.view.webview.html, /Regular mode<\/a><\/p><div data-grid-form="regular" hidden><pre class="grid-value">edited<\/pre><\/div><div data-grid-form="transposed">/);
    // A view of another shape falls back to the text page.
    assert.equal(await h.commands.get(COMMANDS.grid)({ ...input, view: { ...input.view, range: 'x' } }), true);
    assert.match(h.view.webview.html, /<pre>crate · Row 1/);
  } finally { h.controller.dispose(); }
});

test('SQL Documentation follows the caret only after enabling the persisted option', async () => {
  const h = host();
  try {
    await h.controller.open();
    h.editor.selection.active = { line: 0, character: 8 };
    h.listeners.selection({ textEditor: h.editor });
    assert.equal(h.controller.snapshot().history, 1);
    assert.equal(await h.controller.follow(), true);
    assert.equal(h.controller.snapshot().history, 2);
    h.editor.selection.active = { line: 0, character: 14 };
    h.listeners.selection({ textEditor: h.editor });
    assert.equal(h.controller.snapshot().history, 3);
    assert.deepEqual(h.reads, [14, 8, 14]);
    assert.equal(await h.controller.follow(), false);
    assert.deepEqual(h.calls.filter(call => call[0] === 'follow'), [['follow', true], ['follow', false]]);
  } finally { h.controller.dispose(); }
});

test('SQL Documentation refuses untrusted or non-SQL editor input without creating a page', async () => {
  const h = host();
  try {
    h.vscode.workspace.isTrusted = false;
    assert.equal(await h.controller.open(), false);
    assert.equal(h.controller.snapshot().history, 0);
    h.vscode.workspace.isTrusted = true;
    h.document.languageId = 'plaintext';
    assert.equal(await h.controller.open(), true);
    assert.equal(h.controller.snapshot().history, 0);
    assert.match(h.view.webview.html, /Place the caret on a SQL symbol/);
  } finally { h.controller.dispose(); }
});

test('Documentation shows its pages as tabs and tells the workbench the state of its menus', async () => {
  const h = host();
  try {
    assert.equal(h.context.get('rocketbrain.sql.documentationFollowsCaret'), false);
    assert.equal(h.context.get('rocketbrain.sql.documentationHasTabs'), false);
    assert.equal(await h.commands.get(COMMANDS.open)(), true);
    const tabs = () => [...h.view.webview.html.matchAll(/<button role="tab"[^>]*aria-selected="(true|false)">([^<]*)<\/button>/g)]
      .map(([, selected, label]) => label + (selected === 'true' ? ' (selected)' : ''));
    assert.match(h.view.webview.html, /<header role="tablist" aria-label="Documentation tabs"><button role="tab" data-action="select-current" aria-selected="true">\* id<\/button><\/header>/);
    assert.doesNotMatch(h.view.webview.html, /data-action="(back|forward|pin|source|follow|close-all)"/);
    // 0.448.0 drew the tabs and links in the browser's serif font: "font:" with a family alone is not a valid shorthand.
    assert.match(h.view.webview.html, /body\{[^}]*font-family:var\(--vscode-font-family\)/);
    assert.doesNotMatch(h.view.webview.html, /[{;]font:/);
    assert.equal(h.context.get('rocketbrain.sql.documentationCanKeep'), true);
    assert.equal(h.context.get('rocketbrain.sql.documentationManyTabs'), false);
    assert.equal(await h.commands.get(COMMANDS.nextTab)(), false);
    assert.equal(await h.commands.get(COMMANDS.closeOthers)(), false);
    // DataGrip 2026.3: Keep This Documentation turned "* crate" into "crate", and the next page opened "* label" after it.
    assert.equal(await h.commands.get(COMMANDS.pin)(), true);
    assert.deepEqual(tabs(), ['id (selected)']);
    assert.equal(h.context.get('rocketbrain.sql.documentationCanKeep'), false);
    assert.equal(await h.commands.get(COMMANDS.pin)(), false);
    h.editor.selection.active = { line: 0, character: 8 };
    await h.commands.get(COMMANDS.open)();
    assert.deepEqual(tabs(), ['id', '* people (selected)']);
    assert.equal(h.context.get('rocketbrain.sql.documentationManyTabs'), true);
    assert.equal(h.context.get('rocketbrain.sql.documentationCanKeep'), true);
    assert.equal(await h.commands.get(COMMANDS.nextTab)(), true);
    assert.deepEqual(tabs(), ['id (selected)', '* people']);
    assert.equal(h.context.get('rocketbrain.sql.documentationCanKeep'), false);
    assert.equal(await h.commands.get(COMMANDS.previousTab)(), true);
    assert.deepEqual(tabs(), ['id', '* people (selected)']);
    // The menu of a tab chooses the tab and asks the workbench for the tab menu at the point.
    h.message({ action: 'tab-menu', id: 1, x: 20, y: 12 });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(tabs(), ['id (selected)', '* people']);
    assert.deepEqual(h.calls.at(-1), ['command', 'rocketbrain.desktop.toolWindowOptions', { x: 20, y: 12, tab: true }]);
    assert.equal(await h.controller.openTabMenu({ id: 9, x: 1, y: 1 }), false);
    assert.equal(await h.commands.get(COMMANDS.closeTab)(), true);
    assert.deepEqual(tabs(), ['* people (selected)']);
    h.message({ action: 'source' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.calls.some(call => call[0] === 'source'), true, 'F4 in the view still opens the source');
    await h.commands.get(COMMANDS.pin)();
    h.editor.selection.active = { line: 0, character: 14 };
    await h.commands.get(COMMANDS.open)();
    assert.deepEqual(tabs(), ['people', '* id (selected)']);
    assert.equal(await h.commands.get(COMMANDS.closeOthers)(), true);
    assert.deepEqual(tabs(), ['* id (selected)']);
    await h.commands.get(COMMANDS.pin)();
    h.editor.selection.active = { line: 0, character: 8 };
    await h.commands.get(COMMANDS.open)();
    assert.equal(await h.commands.get(COMMANDS.closeTab)(), true);
    assert.deepEqual(tabs(), ['id (selected)'], 'the kept tab takes the view');
    assert.equal(h.calls.some(call => call[1] === 'rocketbrain.desktop.hideToolWindow'), false);
    assert.equal(await h.commands.get(COMMANDS.closeTab)(), true);
    assert.equal(h.context.get('rocketbrain.sql.documentationHasTabs'), false);
    assert.deepEqual(h.calls.at(-1), ['command', 'rocketbrain.desktop.hideToolWindow', 'documentation'], 'the last tab hides the tool window');
    assert.equal(await h.commands.get(COMMANDS.follow)(), true);
    assert.equal(h.context.get('rocketbrain.sql.documentationFollowsCaret'), true);
  } finally { h.controller.dispose(); }
});

test('Auto-Update from Source is on unless it was turned off', () => {
  for (const [stored, expected] of [[undefined, true], [true, true], [false, false]]) {
    const h = host();
    h.controller.dispose();
    const vscode = { ...h.vscode, workspace: { ...h.vscode.workspace, getConfiguration: () => ({ get: (key, fallback) => stored ?? fallback }) } };
    const controller = registerSqlDocumentation(vscode, { documentationAt: () => '' });
    try { assert.equal(controller.snapshot().followCaret, expected); } finally { controller.dispose(); }
  }
});

test('the tool window follows the caret in a SQLite console with the page of its popup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { sourceDocumentationText, FOLLOW_DELAY } = require('../src/db/sql-documentation-vscode');
  const h = host(), asked = [], answers = [];
  const settle = async () => { for (let turn = 0; turn < 5; turn++) await Promise.resolve(); };
  const lamp = { title: 'lamp', rows: [['Data Source', 'local.sqlite'], ['Schema', 'main'], ['Table', 'lamp']], contents: [], lines: [], code: 'create table lamp' };
  const room = { title: 'room', rows: [['Data Source', 'local.sqlite'], ['Table', 'lamp'], ['Column', 'room']], contents: [], code: 'alter table lamp\n    add room text;' };
  const run = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'rocketbrain.db.editorDocumentation') { asked.push(args); return new Promise(done => answers.push(done)); }
    return run(id, ...args);
  };
  await h.vscode.workspace.getConfiguration('rocketbrain.database').update('documentationAutoUpdate', true, 1);
  const controller = registerSqlDocumentation(h.vscode, { documentationAt: () => null });
  const move = character => { h.editor.selection = { active: { line: 0, character } }; h.listeners.selection({ textEditor: h.editor }); };
  try {
    const opened = h.commands.get(COMMANDS.open)();
    assert.equal(asked.length, 1, 'opening asks for the name at the caret');
    answers.shift()(lamp); await opened;
    assert.equal(controller.snapshot().hasPage, true);
    assert.match(h.view.webview.html, /\* lamp/u);
    assert.match(h.view.webview.html, /<b>Data Source<\/b>: local\.sqlite<\/div><div class="line"><b>Schema<\/b>: main<\/div><div class="line"><b>Table<\/b>: lamp<\/div><div class="line">&nbsp;<\/div><pre class="block">create table lamp/u);
    move(3); move(12);
    t.mock.timers.tick(FOLLOW_DELAY - 1); await settle();
    assert.equal(asked.length, 1, 'waits until the caret rests');
    t.mock.timers.tick(1); await settle();
    assert.deepEqual(asked[1], ['file:///project/query.sql', 12]);
    answers.shift()(room); await settle();
    assert.equal(controller.snapshot().history, 2);
    assert.match(h.view.webview.html, /\* room/u);
    // A caret that moved on drops the answer it asked for before.
    move(5); t.mock.timers.tick(FOLLOW_DELAY); await settle();
    const late = answers.shift();
    move(8); late(lamp); await settle();
    assert.match(h.view.webview.html, /\* room/u);
    t.mock.timers.tick(FOLLOW_DELAY); await settle();
    answers.shift()(room); await settle();
    assert.equal(controller.snapshot().history, 2, 'the same object is not a second page');
    // Where nothing is found the page stays.
    move(1); t.mock.timers.tick(FOLLOW_DELAY); await settle();
    answers.shift()(undefined); await settle();
    assert.match(h.view.webview.html, /\* room/u);
    // With kept tabs alone the caret opens no new tab.
    const before = asked.length;
    assert.equal(controller.pin(), true);
    move(20); t.mock.timers.tick(FOLLOW_DELAY); await settle();
    assert.equal(asked.length, before);
    assert.deepEqual([controller.snapshot().pins, controller.snapshot().history], [1, 0]);
    const all = { title: 'x', heading: ['Table', 'x'], rows: [null, ['A', '1']], contents: ['c'], lines: ['l'], code: 'd' };
    assert.equal(sourceDocumentationText(all), 'Table x\n\nA: 1\n\nContents:\n  c\n\nl\n\nd');
  } finally { controller.dispose(); }
});

test('the popup and the tool window build the page of a SQLite name the same way', () => {
  const fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..');
  const body = file => /return \[\.\.\.found\.heading[\s\S]*?\.join\('\\n'\)|const text = \[\.\.\.found\.heading[\s\S]*?\.join\('\\n'\)/u
    .exec(fs.readFileSync(path.join(root, file), 'utf8'))?.[0].replace(/^return |^const text = /u, '').replace(/\s+/gu, ' ');
  const ours = body('src/db/sql-documentation-vscode.js');
  assert.ok(ours);
  assert.equal(ours, body('desktop/workbench/rocketbrainToolWindowLayouts.ts'));
});

test('the tabs tell their number, and the list of tabs shows one of them', async () => {
  const h = host();
  h.vscode.commands.executeCommand = async (id, key, value) => { if (id === 'setContext') h.context.set(key, value); };
  const page = (label, id) => ({ key: label, label, text: label, id });
  const { createDocumentationTabs } = require('../src/documentation-tabs');
  const tabs = createDocumentationTabs(h.vscode, { keys: 'k.', render() {}, hasView: () => true });
  tabs.remember(page('lamp', 1)); tabs.keep(); tabs.remember(page('room', 2));
  assert.equal(h.context.get('k.TabCount'), 2);
  assert.deepEqual(tabs.tabList(), [{ id: 1, title: 'lamp', shown: false }, { title: '* room', shown: true }]);
  assert.equal(tabs.showTab({ id: 1 }), true);
  assert.deepEqual(tabs.tabList().map(tab => tab.shown), [true, false]);
  assert.equal(tabs.showTab({}), true); assert.equal(tabs.showTab({ id: 9 }), false);
  assert.deepEqual(tabs.tabList().map(tab => tab.shown), [false, true]);
  tabs.closeAll(); assert.equal(h.context.get('k.TabCount'), 0); assert.deepEqual(tabs.tabList(), []);
  h.controller.dispose();
});

// docs/desktop-04530-documentation-options.md
test('Ctrl+Q asks the tool window first: it takes the focus while it follows, the name while it does not, and the popup comes otherwise', async () => {
  const h = host(), key = tree => h.commands.get(COMMANDS.key)({ tree }), entered = ['command', VIEW_ID + '.focus'], opened = [...entered, { preserveFocus: true }];
  const taken = () => h.calls.splice(0).filter(call => call[0] === 'command');
  try {
    assert.equal(await key(false), false);
    h.settings.documentationPopupFirst = false;
    assert.equal(await key(false), true);
    assert.deepEqual(taken(), [opened], 'the focus stays in the editor');
    // Auto-Update from Source is off: the name at the caret, again without a popup.
    h.view.visible = true; h.settings.documentationPopupFirst = true; h.editor.selection.active = { line: 0, character: 8 };
    assert.equal(await key(false), true);
    assert.deepEqual(taken(), [opened]); assert.match(h.view.webview.html, /people table/);
    await h.commands.get(COMMANDS.follow)(); taken();
    assert.equal(h.context.get('rocketbrain.sql.documentationFollowing'), true);
    assert.equal(await key(false), true);
    assert.deepEqual(taken(), [entered]);
    assert.equal(h.controller.pin(), true);
    assert.equal(h.context.get('rocketbrain.sql.documentationFollowing'), false);
    assert.equal(await key(false), false, 'kept tabs alone leave the key to the popup');
  } finally { h.controller.dispose(); }
});

test('the window follows the rows of Database Explorer while the tree has the focus, and the name under the mouse', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { FOLLOW_DELAY } = require('../src/db/sql-documentation-vscode'), h = host();
  const settle = async () => { for (let turn = 0; turn < 8; turn++) await Promise.resolve(); };
  let select, focused = true, row = { title: 'second.sqlite', rows: [['Dialect', 'SQLite']], contents: [] };
  const run = h.vscode.commands.executeCommand, rows = [], sizes = [];
  h.vscode.commands.executeCommand = async (id, ...args) => id === 'rocketbrain.db.sourceDocumentation' ? (rows.push(row?.title), row) : id === 'rocketbrain.desktop.databaseTreeFocused' ? focused : run(id, ...args);
  h.settings.documentationAutoUpdate = true;
  const controller = registerSqlDocumentation(h.vscode, { documentationAt: (_document, position) => position.character === 14 ? 'id' : 'people table' },
    { database: { onDidChangeDatabaseTreeSelection(listener) { select = listener; return { dispose() { select = undefined; } }; } }, sized: value => sizes.push(value) });
  const choose = async () => { select(); t.mock.timers.tick(FOLLOW_DELAY); await settle(); }, html = () => h.view.webview.html;
  try {
    await choose(); assert.deepEqual(rows, [], 'no window yet');
    await h.commands.get(COMMANDS.open)(); await choose();
    assert.match(html(), /<b>Dialect<\/b>: SQLite/u);
    // A row without documentation keeps the page, and so does a row chosen from elsewhere.
    row = undefined; await choose(); assert.match(html(), /<b>Dialect<\/b>: SQLite/u);
    row = { title: 'main', rows: [], lines: ['read today'], contents: [] }; focused = false; await choose(); assert.match(html(), /<b>Dialect<\/b>: SQLite/u);
    focused = true; await choose(); assert.match(html(), /read today/u);
    // Ctrl+Q in the tree keeps the focus there.
    h.view.visible = true; h.calls.length = 0;
    assert.equal(await h.commands.get(COMMANDS.key)({ tree: true }), true);
    assert.deepEqual(h.calls, [['command', VIEW_ID + '.focus', { preserveFocus: true }]]);
    row = undefined; assert.equal(await h.commands.get(COMMANDS.key)({ tree: true }), false);
    const hover = (...args) => h.commands.get(COMMANDS.hover)(...args);
    assert.equal(await hover('file:///project/query.sql', 0, 8), true); assert.match(html(), /people table/u);
    assert.equal(await hover('file:///project/other.sql', 0, 8), false);
    h.settings.documentationFontSize = 16; h.listeners.configuration({ affectsConfiguration: name => name === 'rocketbrain.database.documentationFontSize' });
    assert.deepEqual(h.posted, [{ fontSize: 16 }]);
    await h.commands.get(COMMANDS.size)(18); assert.deepEqual(h.posted.at(-1), { fontSize: 18 }); assert.deepEqual(sizes, [16, 18], 'the popup of the grid hears of it too');
    assert.equal(controller.pin(), true); assert.equal(await hover('file:///project/query.sql', 0, 14), false);
  } finally { controller.dispose(); }
  assert.equal(select, undefined);
});
