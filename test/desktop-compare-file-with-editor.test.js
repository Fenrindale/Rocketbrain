'use strict';

// Compare File with Editor on a file row of the Project view and of the Files window: the chosen file on the left, the file of the
// editor in front on the right (docs/desktop-04060-compare-file-with-editor.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createFilesCompare } = require('../src/project-compare-vscode');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

function host(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-editor-compare-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of [['sql/plan.sql', 'select 1;\n'], ['sql/sketch.sql', 'select 2;\n']]) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  const calls = [], state = {};
  class Uri { constructor(fsPath, scheme = 'file') { this.scheme = scheme; this.authority = ''; this.query = ''; this.fragment = ''; this.fsPath = fsPath; this.path = fsPath; }
    static file(fsPath) { return new Uri(fsPath); } }
  const inside = uri => path.relative(root, uri.fsPath) && !path.relative(root, uri.fsPath).startsWith('..');
  const vscode = {
    Uri, ViewColumn: { Active: -1 },
    workspace: { getWorkspaceFolder: uri => inside(uri) ? { uri: Uri.file(root) } : undefined },
    window: { get activeTextEditor() { return state.editor && { document: { uri: state.editor } }; } },
    commands: { executeCommand: async (...args) => { calls.push(args); } }
  };
  const row = (name, kind = 'file') => ({ resourceUri: Uri.file(path.join(root, name)), contextValue: `rocketbrain.dbFiles.${kind}` });
  const files = createFilesCompare(vscode, { filesSelection: () => undefined, isDisposed: () => false });
  return { root, row, calls, state, files, Uri };
}

test('the chosen file goes on the left and the file of the editor on the right, named "chosen - editor"', async t => {
  const h = host(t);
  h.state.editor = h.Uri.file(path.join(h.root, 'sql/sketch.sql'));
  await h.files.compareFileWithEditor(h.row('sql/plan.sql'));
  assert.deepEqual(h.calls, [['vscode.diff', h.row('sql/plan.sql').resourceUri, h.state.editor, 'plan.sql - sketch.sql', { preview: false }]]);
  // A console or a new file in the editor counts too: the right side is whatever the editor holds.
  h.calls.length = 0;
  h.state.editor = new h.Uri('Untitled-1', 'untitled');
  await h.files.compareFileWithEditor(h.row('sql/plan.sql'));
  assert.equal(h.calls[0][3], 'plan.sql - Untitled-1');
});

test('the row refuses a folder, an empty editor and the file the editor already holds', async t => {
  const h = host(t);
  h.state.editor = h.Uri.file(path.join(h.root, 'sql/sketch.sql'));
  await assert.rejects(h.files.compareFileWithEditor(h.row('sql', 'directory')), /^Error: Select a file\.$/u);
  await assert.rejects(h.files.compareFileWithEditor(h.row('sql/sketch.sql')), /holds the chosen file/u);
  if (process.platform === 'win32') await assert.rejects(h.files.compareFileWithEditor(h.row('SQL/SKETCH.SQL')), /holds the chosen file/u);
  h.state.editor = undefined;
  await assert.rejects(h.files.compareFileWithEditor(h.row('sql/plan.sql')), /Open a file in the editor first/u);
  assert.deepEqual(h.calls, []);
});

const spec = name => {
  const line = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith(`export const ${name}`));
  return JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, ''));
};

test('the row follows Compare With… in the file menus of the Project view and of the Files window', () => {
  for (const [name, place, command] of [['intellijContextMenuSpec', 'project-file', 'rocketbrain.project.compareFileWithEditor'],
    ['datagripContextMenuSpec', 'files-file', 'rocketbrain.db.files.compareFileWithEditor']]) {
    const items = spec(name).find(item => item.place === place).items, at = items.findIndex(row => row.t === 'Compare With…');
    assert.deepEqual(items[at + 1], { t: 'Compare File with Editor', c: command, w: 'rocketbrain.tree.otherEditorFile' }, place);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  assert.ok(manifest.contributes.commands.some(entry => entry.command === 'rocketbrain.db.files.compareFileWithEditor' && /datagrip/u.test(entry.enablement)));
  assert.match(fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8'), /registerCommand\('rocketbrain\.db\.files\.compareFileWithEditor', async item => \{\n\s+try \{ return await filesCompare\.compareFileWithEditor\(item\);/u);
});

test('the workbench shows the row only on a file row while the editor holds another file', () => {
  const listeners = [], settings = { onDidActiveEditorChange: listener => { listeners.push(listener); return { dispose() {} }; } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const uri = name => ({ scheme: 'file', toString: () => `file:///d%3A/work/shop/${name}` });
  const focus = (tree, name, contextValue) => { for (const listener of tree.focusListeners) listener({ focus: { resourceUri: uri(name), contextValue }, selection: [] }); };
  const editor = name => { settings.activeEditor = name && { resource: uri(name) }; for (const listener of listeners) listener(); };
  const shown = () => workbench.contextValue('rocketbrain.tree.otherEditorFile');
  editor('src/Till.java');
  focus(workbench.projectTree, 'src/Note.java', 'rocketbrain.project.file.java.source');
  assert.equal(shown(), true);
  focus(workbench.projectTree, 'src/Till.java', 'rocketbrain.project.file.java.source');
  assert.equal(shown(), false);
  editor('src/Note.java');
  assert.equal(shown(), true);
  focus(workbench.projectTree, 'src', 'rocketbrain.project.directory.mark-source');
  assert.equal(shown(), false);
  focus(workbench.filesTree, 'sql/plan.sql', 'rocketbrain.dbFiles.file.typed');
  assert.equal(shown(), true);
  editor(undefined);
  assert.equal(shown(), false);
});
