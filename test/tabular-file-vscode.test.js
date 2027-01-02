'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { workbook } = require('./helpers/xlsx-fixture');
const { registerTabularFiles, fileUri, pageSnapshot, webviewHtml, commandId, fragmentCommandId } = require('../src/db/tabular-file-vscode');

async function temporary(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-table-ui-'));
  t.after(async () => { for (const name of await fs.readdir(folder)) await fs.unlink(path.join(folder, name)); await fs.rmdir(folder); });
  return folder;
}

function mockVscode(picks, { trusted = true } = {}) {
  const sent = [], panels = [], commands = new Map();
  const vscode = {
    ViewColumn: { Active: 1 }, workspace: { isTrusted: trusted },
    commands: { registerCommand(id, fn) { commands.set(id, fn); return { dispose() { commands.delete(id); } }; } },
    window: {
      activeTextEditor: undefined,
      async showQuickPick(items) { const selected = picks.shift(); return selected === undefined ? undefined : items.find(selected); },
      async showWarningMessage() { return 'Discard edits'; },
      createWebviewPanel() {
        const panel = { disposed: false, webview: {
          html: '', onDidReceiveMessage(fn) { panel.receive = fn; return { dispose() {} }; },
          async postMessage(message) { sent.push(message); }
        }, onDidDispose(fn) { panel.didDispose = fn; }, dispose() { this.disposed = true; this.didDispose?.(); } };
        panels.push(panel); return panel;
      }
    }
  };
  return { vscode, sent, panels, commands };
}

test('file-as-table command has explicit format choice, edit, save and cancelled configuration', async t => {
  const file = path.join(await temporary(t), 'data.csv');
  await fs.writeFile(file, 'name,score\nAda,42\n');
  const mock = mockVscode([item => item.delimiter === ',', item => item.value === true]);
  const registration = registerTabularFiles({ subscriptions: [] }, mock.vscode);
  assert.equal(registration.commandId, commandId);
  const uri = { scheme: 'file', fsPath: file, authority: '' };
  const opened = await mock.commands.get(commandId)({ resourceUri: uri });
  assert.equal(opened.state, 'opened');
  assert.match(opened.panel.webview.html, /Configure format/);
  opened.panel.receive({ kind: 'ready' }); await opened.whenIdle();
  assert.deepEqual(mock.sent.at(-1).rows, [['Ada', '42']]);
  opened.panel.receive({ kind: 'edit', row: 0, column: 1, value: '43' }); await opened.whenIdle();
  assert.equal(mock.sent.at(-1).kind, 'changed');
  assert.equal(opened.model.dirty, true);
  opened.panel.receive({ kind: 'save' }); await opened.whenIdle();
  assert.equal(await fs.readFile(file, 'utf8'), 'name,score\nAda,43\n');
  assert.equal(mock.sent.at(-1).dirty, false);
  registration.dispose();
  assert.equal(opened.panel.disposed, true);
});

test('file-as-table UI reports stale writes and never overwrites changed files', async t => {
  const file = path.join(await temporary(t), 'data.tsv');
  await fs.writeFile(file, 'name\tscore\nAda\t42\n');
  const mock = mockVscode([item => item.delimiter === '\t', item => item.value === true]);
  const view = registerTabularFiles({ subscriptions: [] }, mock.vscode);
  const opened = await view.open({ scheme: 'file', fsPath: file, authority: '' });
  opened.panel.receive({ kind: 'edit', row: 0, column: 1, value: '43' }); await opened.whenIdle();
  await fs.writeFile(file, 'name\tscore\nAda\t44\n');
  opened.panel.receive({ kind: 'save' }); await opened.whenIdle();
  assert.match(mock.sent.at(-1).message, /changed outside/);
  assert.equal(await fs.readFile(file, 'utf8'), 'name\tscore\nAda\t44\n');
  view.dispose();
});

test('file-as-table save stops while the same file has unsaved text-editor changes', async t => {
  const file = path.join(await temporary(t), 'data.csv');
  await fs.writeFile(file, 'name\nAda\n');
  const mock = mockVscode([item => item.delimiter === ',', item => item.value === true]);
  const view = registerTabularFiles({ subscriptions: [] }, mock.vscode);
  const uri = { scheme: 'file', fsPath: file, authority: '' };
  const opened = await view.open(uri);
  opened.panel.receive({ kind: 'edit', row: 0, column: 0, value: 'Grace' }); await opened.whenIdle();
  mock.vscode.workspace.textDocuments = [{ isDirty: true, uri }];
  opened.panel.receive({ kind: 'save' }); await opened.whenIdle();
  assert.match(mock.sent.at(-1).message, /text editor/);
  assert.equal(await fs.readFile(file, 'utf8'), 'name\nAda\n');
  view.dispose();
});

test('XLSX sheet view is read-only, rejects edits and requires a local file', async t => {
  const file = path.join(await temporary(t), 'book.xlsx');
  await fs.writeFile(file, workbook({ rows: [['name'], ['Ada']] }));
  const mock = mockVscode([item => item.sheetId === '1', item => item.value === true]);
  const view = registerTabularFiles({ subscriptions: [] }, mock.vscode);
  const opened = await view.open({ scheme: 'file', fsPath: file, authority: '' });
  opened.panel.receive({ kind: 'ready' }); await opened.whenIdle();
  assert.equal(mock.sent.at(-1).readOnly, true);
  opened.panel.receive({ kind: 'edit', row: 0, column: 0, value: 'Grace' }); await opened.whenIdle();
  assert.match(mock.sent.at(-1).message, /read-only/);
  assert.throws(() => fileUri(mock.vscode, { scheme: 'https', fsPath: file }), /local CSV/);
  assert.throws(() => fileUri(mock.vscode, { scheme: 'file', fsPath: path.join(path.dirname(file), 'x.sql') }), /supports local/);
  view.dispose();
});

test('snapshots remain bounded by page and webview uses text nodes rather than source HTML', () => {
  const model = { kind: 'dsv', file: '/tmp/x.csv', delimiter: ',', headers: ['<script>'],
    rows: Array.from({ length: 41 }, (_, i) => [String(i)]), dirty: false, readOnly: false };
  const first = pageSnapshot(model, 0), last = pageSnapshot(model, 2);
  assert.equal(first.rows.length, 20);
  assert.equal(last.rows.length, 1);
  assert.equal(last.page, 3);
  const html = webviewHtml('nonce');
  assert.match(html, /textContent=cell/);
  assert.doesNotMatch(html, /innerHTML/);
});

/** An editor with a text, whose changes go where the table asks for them. */
function textEditor(mock, text, from, to) {
  const changes = new Set(), closes = new Set(), on = set => listener => { set.add(listener); return { dispose: () => set.delete(listener) }; }; let now = text;
  class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
  const document = { uri: { scheme: 'file', fsPath: 'C:\\\\work\\\\console.sql', path: '/work/console.sql' }, version: 1, isClosed: false, eol: 1, getText: range => range ? now.slice(range.start, range.end) : now, offsetAt: place => place, positionAt: offset => offset };
  const change = (at, end, words) => { now = now.slice(0, at) + words + now.slice(end); document.version++; for (const listener of changes) listener({ document, contentChanges: [{ rangeOffset: at, rangeLength: end - at, text: words }] }); };
  const made = { document, change, written: [], isLocked: false, close() { document.isClosed = true; for (const listener of closes) listener(document); } };
  Object.assign(mock.vscode, { Range, EndOfLine: { CRLF: 2 }, WorkspaceEdit: class { replace(...all) { this.all = all; } } }); mock.vscode.window.activeTextEditor = { document, selection: { start: from, end: to, isEmpty: from === to } }; mock.vscode.window.showErrorMessage = async words => { mock.sent.push({ kind: 'shown', message: words }); };
  mock.ran = []; mock.vscode.commands.executeCommand = async id => { mock.ran.push(id); };
  Object.assign(mock.vscode.workspace, { onDidChangeTextDocument: on(changes), onDidCloseTextDocument: on(closes), applyEdit: async edit => { if (made.isLocked) return false; const [, range, words] = edit.all; made.written.push(words); change(range.start, range.end, words); return true; } });
  return made;
}

test('a selected part of a text is edited as a table, and each change stands in the text at once', async () => {
  const mock = mockVscode([item => item.delimiter === ',', item => item.value === true]), head = 'select 1;\n', table = 'name,score\nAda,42\nBo,7', tail = '\nselect 2;\n', editor = textEditor(mock, head + table + tail, head.length, head.length + table.length);
  const view = registerTabularFiles({ subscriptions: [] }, mock.vscode), opened = await view.openFragment(), send = async message => { opened.panel.receive(message); await opened.whenIdle(); return mock.sent.at(-1); }, text = () => editor.document.getText();
  assert.deepEqual(mock.ran, ['workbench.action.newGroupBelow']); const first = await send({ kind: 'ready' }); assert.deepEqual([first.file, first.isFragment, first.headers, first.rows], ['console.sql (fragment)', true, ['name', 'score'], [['Ada', '42'], ['Bo', '7']]]);
  assert.deepEqual(await send({ kind: 'edit', row: 0, column: 1, value: '4,3' }), { kind: 'changed', isFragment: true }); assert.equal(text(), `${head}name,score\nAda,"4,3"\nBo,7${tail}`); assert.equal(editor.written.at(-1).includes('Bo'), false, 'only what is different is written');
  assert.equal((await send({ kind: 'addRow', row: 1 })).row, 1); assert.equal(text(), `${head}name,score\nAda,"4,3"\n,\nBo,7${tail}`); await send({ kind: 'edit', row: 1, column: 0, value: 'Cy' }); const left = await send({ kind: 'deleteRow', row: 0 }); assert.deepEqual([left.rows, left.row], [[['Cy', ''], ['Bo', '7']], 0]); assert.equal(text(), `${head}name,score\nCy,\nBo,7${tail}`);
  // What somebody writes before it moves it, what is written in it is read again, and behind it nothing happens.
  editor.change(0, 0, '-- a note\n'); const before = mock.sent.length; editor.change(text().length, text().length, 'select 3;'); await opened.whenIdle(); assert.equal(mock.sent.length, before); const at = text().indexOf('Bo'); editor.change(at, at + 2, 'Bob'); await opened.whenIdle(); assert.deepEqual(mock.sent.at(-1).rows, [['Cy', ''], ['Bob', '7']]);
  await send({ kind: 'edit', row: 1, column: 1, value: '8' }); assert.equal(text(), `-- a note\n${head}name,score\nCy,\nBob,8${tail}select 3;`); assert.equal(text().slice(...opened.place), 'name,score\nCy,\nBob,8');
  // A text that is no table any more, one that cannot be changed and one that is closed.
  const comma = text().indexOf('Bob,') + 3; editor.change(comma, comma + 1, ''); await opened.whenIdle(); assert.equal(mock.sent.at(-1).kind, 'error'); assert.equal(opened.model.readOnly, true); editor.change(comma, comma, ','); await opened.whenIdle(); assert.equal(opened.model.readOnly, false);
  editor.isLocked = true; assert.match((await send({ kind: 'edit', row: 0, column: 0, value: 'No' })).message, /cannot be changed/u); assert.equal(opened.model.rows[0][0], 'Cy'); editor.isLocked = false;
  editor.close(); await opened.whenIdle(); assert.equal(mock.sent.at(-1).note, 'The text is closed'); assert.match((await send({ kind: 'edit', row: 0, column: 0, value: 'No' })).message, /read-only/u); view.dispose();
});

test('the table of a part needs a selection, puts the sign of the text first and can be left', async () => {
  const mock = mockVscode([]), asked = []; mock.vscode.window.showQuickPick = async (items, { title }) => { asked.push([title, items[0].label]); return undefined; }; const text = 'a\tb\n1\t2\n', editor = textEditor(mock, text, 0, text.length), view = registerTabularFiles({ subscriptions: [] }, mock.vscode);
  assert.deepEqual(await view.openFragment(), { state: 'cancelled' }); assert.deepEqual(asked, [['Configure CSV Format for console.sql Fragment', 'TSV · tab-separated']]); mock.vscode.window.activeTextEditor.selection.isEmpty = true; await mock.commands.get(fragmentCommandId)(); assert.match(mock.sent.at(-1).message, /Select the lines/u); assert.equal(editor.written.length, 0); view.dispose();
});

test('rows are added to a file and taken away, and are saved with it', async t => {
  const file = path.join(await temporary(t), 'data.csv'); await fs.writeFile(file, 'name,score\nAda,42\n'); const mock = mockVscode([item => item.delimiter === ',', item => item.value === true]), view = registerTabularFiles({ subscriptions: [] }, mock.vscode), opened = await view.open({ scheme: 'file', fsPath: file, authority: '' });
  for (const message of [{ kind: 'addRow' }, { kind: 'edit', row: 1, column: 0, value: 'Bo' }, { kind: 'deleteRow', row: 0 }, { kind: 'save' }]) opened.panel.receive(message); await opened.whenIdle(); assert.equal(await fs.readFile(file, 'utf8'), 'name,score\nBo,\n'); opened.panel.receive({ kind: 'deleteRow', row: 4 }); await opened.whenIdle(); assert.match(mock.sent.at(-1).message, /Choose a row/u); view.dispose();
});
