'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { workbook } = require('./helpers/xlsx-fixture');
const { registerTabularFiles, fileUri, pageSnapshot, webviewHtml, commandId } = require('../src/db/tabular-file-vscode');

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
