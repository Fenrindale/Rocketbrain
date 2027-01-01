'use strict';

// Compare With… (Ctrl+D) on a file or directory row of the Files window of the Database mode, as recorded in DataGrip 2026.3
// (_local/qa-0351/observed.md; docs/desktop-03610-files-compare-with.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createFilesCompare } = require('../src/project-compare-vscode');

function host(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-files-compare-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of [['sql/left.sql', 'select 1;\n'], ['sql/right.sql', 'select 2;\n'], ['other/left.sql', 'select 3;\n']]) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  const asked = [], calls = [], panels = [], answers = [];
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.authority = ''; this.query = ''; this.fragment = ''; this.fsPath = fsPath; }
    static file(fsPath) { return new Uri(fsPath); } }
  const inside = uri => path.relative(root, uri.fsPath) && !path.relative(root, uri.fsPath).startsWith('..');
  const vscode = {
    Uri, ViewColumn: { Active: -1 },
    workspace: { getWorkspaceFolder: uri => inside(uri) ? { uri: Uri.file(root) } : undefined },
    window: {
      showOpenDialog: async options => { asked.push(options); return answers.shift(); },
      createWebviewPanel: (id, title) => {
        const panel = { id, title, webview: { cspSource: 'test', html: '', onDidReceiveMessage() {}, postMessage: async () => true }, onDidDispose() {}, dispose() {} };
        panels.push(panel);
        return panel;
      }
    },
    commands: { executeCommand: async (...args) => { calls.push(args); } }
  };
  const row = (name, kind = 'file') => ({ resourceUri: Uri.file(path.join(root, name)), contextValue: `rocketbrain.dbFiles.${kind}` });
  return { root, vscode, row, asked, calls, panels, answers, Uri };
}

test('a file row of Files opens the chooser DataGrip shows and compares the chosen file in a diff', async t => {
  const h = host(t);
  let chosen = h.row('sql/left.sql');
  const files = createFilesCompare(h.vscode, { filesSelection: () => chosen, isDisposed: () => false });
  h.answers.push([h.Uri.file(path.join(h.root, 'sql/right.sql'))]);
  await files.compareWith();
  assert.deepEqual({ ...h.asked[0] }, { title: 'Select File to Compare', canSelectFiles: true, canSelectFolders: false, canSelectMany: false, openLabel: 'Compare' });
  assert.equal(h.calls.length, 1);
  const [id, left, right, title] = h.calls[0];
  assert.deepEqual([id, path.relative(h.root, left.fsPath), path.relative(h.root, right.fsPath), title],
    ['vscode.diff', path.join('sql', 'left.sql'), path.join('sql', 'right.sql'), 'left.sql - right.sql']);
  // The row the menu was opened on wins over the selection, and cancelling the chooser compares nothing.
  chosen = undefined;
  h.answers.push(undefined);
  await files.compareWith(h.row('other/left.sql'));
  assert.equal(h.asked.length, 2);
  assert.equal(h.calls.length, 1);
});

test('two chosen rows of Files are compared with each other without a chooser; a menu on a third row asks for its other side', async t => {
  const h = host(t), pair = [h.row('sql/left.sql'), h.row('sql/right.sql')], files = createFilesCompare(h.vscode, { filesSelection: () => pair, isDisposed: () => false });
  for (const row of [undefined, pair[1]]) await files.compareWith(row);
  assert.equal(h.asked.length, 0); assert.deepEqual(h.calls.map(call => call[3]), ['left.sql - right.sql', 'left.sql - right.sql']);
  h.answers.push(undefined); await files.compareWith(h.row('other/left.sql')); assert.deepEqual([h.asked.length, h.calls.length], [1, 2]);
  pair[1] = h.row('sql', 'directory'); await assert.rejects(files.compareWith(), /two files or two directories/u);
});

test('a directory row of Files compares the chosen directory in the Compare Directories window', async t => {
  const h = host(t);
  const files = createFilesCompare(h.vscode, { filesSelection: () => undefined, isDisposed: () => false });
  h.answers.push([h.Uri.file(path.join(h.root, 'other'))]);
  await files.compareWith(h.row('sql', 'directory'));
  assert.deepEqual([h.asked[0].title, h.asked[0].canSelectFiles, h.asked[0].canSelectFolders], ['Select File to Compare', false, true]);
  assert.deepEqual(h.panels.map(panel => [panel.id, panel.title]), [['rocketbrain.directoryCompare', 'Compare Directories']]);
  // A file chosen for a directory is not compared.
  h.answers.push([h.Uri.file(path.join(h.root, 'sql/right.sql'))]);
  await assert.rejects(files.compareWith(h.row('sql', 'directory')), /two files or two directories/u);
});

test('Files compares what has a place on the disk, also a console and a folder below Scratches and Consoles', async t => {
  const h = host(t);
  let disposed = false;
  const files = createFilesCompare(h.vscode, { filesSelection: () => undefined, isDisposed: () => disposed });
  const refused = /Select a file or a directory in Files/u;
  await assert.rejects(files.compareWith(), refused);
  // Scratches and Consoles itself has no place.
  await assert.rejects(files.compareWith({ kind: 'special', contextValue: 'rocketbrain.dbFiles.special' }), refused);
  assert.equal(h.asked.length, 0);
  await files.compareWith(h.row('sql/left.sql', 'console'));
  await files.compareWith({ kind: 'consoles', contextValue: 'rocketbrain.dbFiles.consoles', folder: h.Uri.file(path.join(h.root, 'sql')) });
  assert.deepEqual(h.asked.map(({ canSelectFiles, canSelectFolders }) => [canSelectFiles, canSelectFolders]), [[true, false], [false, true]]);
  disposed = true;
  await assert.rejects(files.compareWith(h.row('sql/left.sql')), refused);
  assert.equal(h.asked.length, 2);
});

test('the Files rows and Ctrl+D of Files run the Files compare', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.contributes.commands.some(item => item.command === 'rocketbrain.db.files.compareWith'));
  const { newBindings } = require('../desktop/keyboard-defaults.cjs');
  const key = newBindings.find(([, command]) => command === 'rocketbrain.db.files.compareWith');
  assert.equal(key[0], 'ctrl+d');
  assert.match(key[2], /focusedView == rocketbrain\.dbFiles && listFocus && !inputFocus && rocketbrain\.dbFiles\.placeSelected/u);
  const extension = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  assert.match(extension, /registerCommand\('rocketbrain\.db\.files\.compareWith'/u);
});
