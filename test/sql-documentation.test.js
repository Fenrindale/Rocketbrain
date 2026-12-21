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
  const webview = { html: '', onDidReceiveMessage(listener) { listeners.message = listener; return { dispose() {} }; } };
  const view = { webview, onDidDispose() { return { dispose() {} }; } };
  let provider, follow = false;
  const vscode = { Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    ConfigurationTarget: { Global: 1 },
    window: { activeTextEditor: editor,
      registerWebviewViewProvider(id, value) { assert.equal(id, VIEW_ID); provider = value; return { dispose() {} }; },
      onDidChangeTextEditorSelection(listener) { listeners.selection = listener; return { dispose() {} }; },
      async showTextDocument(value, options) { calls.push(['source', value, options]); },
      showInformationMessage(message) { calls.push(['message', message]); } },
    workspace: { isTrusted: true,
      getConfiguration(section) { assert.equal(section, 'rocketbrain.database'); return {
        get: () => follow,
        async update(key, value, target) { assert.equal(key, 'documentationAutoUpdate'); assert.equal(target, 1);
          follow = value; calls.push(['follow', value]); }
      }; },
      async openTextDocument(uri) { assert.equal(uri, document.uri); return document; } },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id) { calls.push(['command', id]);
        if (id === VIEW_ID + '.focus') provider.resolveWebviewView(view); }
    } };
  const reads = [];
  const controller = registerSqlDocumentation(vscode, { documentationAt(doc, position) {
    assert.equal(doc, document); reads.push(position.character);
    return position.character === 14 ? 'id <script>alert(1)</script>' : 'people table';
  } }, dependencies);
  return { controller, vscode, editor, document, view, commands, calls, reads, listeners, message: value => listeners.message(value) };
}

test('SQL Documentation opens a safe bottom view with history, pinned tab and source navigation', async () => {
  const h = host();
  try {
    assert.equal(await h.commands.get(COMMANDS.open)(), true);
    assert.match(h.view.webview.html, /id &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(h.view.webview.html, /<script>alert\(1\)<\/script>/);
    assert.equal(h.controller.snapshot().history, 1);
    assert.equal(h.controller.pin(), true);
    assert.equal(h.controller.snapshot().pins, 1);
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
    h.message({ action: 'select-pin', id: 1 });
    assert.equal(h.controller.snapshot().selectedPin, 1);
    h.message({ action: 'close-pin', id: 1 });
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
    assert.match(h.view.webview.html, /data-action="source" disabled aria-label="Edit Source"/);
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
    assert.match(html, /<strong>\[1x2\.\.2x2\] \*<\/strong>/);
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
