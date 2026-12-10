'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { commandId, registerReadOnlyAttribute } = require('../src/read-only-attribute-vscode');

function harness(modes) {
  const commands = new Map(), executed = [], listeners = [];
  const item = { shown: false, show() { this.shown = true; }, hide() { this.shown = false; }, dispose() {} };
  let created;
  const vscode = {
    StatusBarAlignment: { Left: 1, Right: 2 },
    window: {
      activeTextEditor: undefined,
      createStatusBarItem(id, alignment, priority) { created = { id, alignment, priority }; return item; },
      onDidChangeActiveTextEditor(listener) { listeners.push(listener); return { dispose() {} }; },
    },
    commands: {
      registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; },
      executeCommand(id) { executed.push(id); return Promise.resolve(); },
    },
  };
  const files = {
    async stat(file) { if (!modes.has(file)) throw new Error('missing'); return { mode: modes.get(file) }; },
    async chmod(file, mode) { modes.set(file, mode); },
  };
  const open = async (fsPath, scheme = 'file') => {
    vscode.window.activeTextEditor = fsPath ? { document: { uri: { fsPath, scheme } } } : undefined;
    for (const listener of listeners) listener();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { vscode, files, item, commands, executed, open, created: () => created };
}

test('Read-Only Attribute shows the lock of the file in the editor and changes the attribute', async () => {
  const modes = new Map([['C:\\demo\\App.java', 0o100666], ['C:\\demo\\Locked.java', 0o100444]]);
  const h = harness(modes);
  const widget = registerReadOnlyAttribute(h.vscode, h.files);
  assert.deepEqual(h.created(), { id: 'readOnlyAttribute', alignment: 2, priority: 100.05 });
  assert.equal(h.item.name, 'Read-Only Attribute');
  assert.equal(h.item.command, commandId);
  await h.open('C:\\demo\\App.java');
  assert.deepEqual([h.item.shown, h.item.text, h.item.tooltip], [true, '$(unlock)', 'Make file read-only']);
  assert.equal(await h.commands.get(commandId)(), true);
  assert.equal(modes.get('C:\\demo\\App.java') & 0o222, 0, 'the file is read-only on disk');
  assert.deepEqual(h.executed, ['workbench.action.files.setActiveEditorReadonlyInSession']);
  assert.deepEqual([h.item.text, h.item.tooltip], ['$(lock)', 'Make file writable']);
  await h.commands.get(commandId)();
  assert.notEqual(modes.get('C:\\demo\\App.java') & 0o200, 0, 'the file is writable again');
  assert.equal(h.executed.at(-1), 'workbench.action.files.resetActiveEditorReadonlyInSession');
  await h.open('C:\\demo\\Locked.java');
  assert.deepEqual([h.item.text, h.item.tooltip], ['$(lock)', 'Make file writable']);
  // Editors that are not files on disk have no lock.
  await h.open('C:\\demo\\Untitled-1', 'untitled');
  assert.equal(h.item.shown, false);
  assert.equal(await h.commands.get(commandId)(), false);
  await h.open('C:\\demo\\Gone.java');
  assert.equal(h.item.shown, false);
  widget.dispose();
});
