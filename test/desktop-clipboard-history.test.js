'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { clipboardHistory, createClipboardHistory, instrumentClipboard } = require('../src/desktop-clipboard-history');
const { createDesktopExtensionProfile } = require('../src/desktop-extension-profile');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');
const path = require('node:path');

test('history combines IDE writes with the latest external clipboard value without retaining older external entries', async () => {
  const state = { text: 'Clipboard from another app', readText() { return this.text; },
    async writeText(value) { this.text = value; } };
  const exposed = instrumentClipboard(state);
  const history = clipboardHistory(exposed);
  await exposed.writeText('IDE file path');
  await exposed.writeText('IDE copy');
  state.text = 'Unobserved external value';
  state.text = 'Most recent external copy';
  await history.captureCurrent();
  assert.deepEqual(history.snapshot(), ['Most recent external copy', 'IDE copy', 'IDE file path']);
  await exposed.writeText('IDE file path');
  assert.deepEqual(history.snapshot(), ['IDE file path', 'Most recent external copy', 'IDE copy']);
});

test('memory limits keep recent reasonable entries without exposing clipboard read failures', async () => {
  const history = createClipboardHistory({ readText() { throw Error('Clipboard unavailable'); } });
  for (let number = 1; number <= 101; number++) history.remember('Entry ' + number);
  history.remember('a'.repeat(8 * 1024 * 1024 + 1));
  history.remember('');
  await history.captureCurrent();
  assert.equal(history.snapshot().length, 100);
  assert.equal(history.snapshot()[0], 'Entry 101');
  assert.equal(history.snapshot().at(-1), 'Entry 2');
});

test('desktop activation preserves permission-gated API getters without reading them', async () => {
  const systemClipboard = { readText: async () => '', writeText: async () => {} };
  const env = { clipboard: systemClipboard };
  let reads = 0;
  Object.defineProperty(env, 'guardedHostValue', {
    enumerable: true, get() { reads++; throw Error('Requires a host capability'); }
  });
  const host = { env, commands: {} };
  const context = { extension: { packageJSON: { rocketbrainDesktopProfile: { version: 1 } } } };
  const desktop = createDesktopExtensionProfile(host, context).vscode;
  assert.equal(reads, 0);
  await desktop.env.clipboard.writeText('Owned action');
  assert.deepEqual(clipboardHistory(desktop.env.clipboard).snapshot(), ['Owned action']);
  assert.equal(reads, 0);
  assert.throws(() => desktop.env.guardedHostValue, /host capability/);
  assert.equal(host.env, env);
  assert.equal(host.env.clipboard, systemClipboard);
});

test('Paste from History waits for the previous editor cut and preserves invocation order', async () => {
  const commands = new Map(), picked = [], editTexts = [];
  const deferred = () => {
    let resolve;
    return { done:new Promise(completed => { resolve = completed; }), resolve };
  };
  const copy = deferred(), cut = deferred();
  const document = {version:1};
  const editor = { document,selections:[],edit:async work => {
    work({replace(_selection,text) { editTexts.push(text); }});
  }};
  const clipboard = instrumentClipboard({ readText:async () => { throw Error('Clipboard unavailable'); } });
  const disposable = () => ({dispose() {}});
  const vscode = {
    ThemeColor: class {},
    CodeActionKind:{RefactorRewrite:{}},
    env:{clipboard},
    workspace:{onDidChangeTextDocument:disposable},
    languages:{registerCodeActionsProvider:disposable},
    window:{ activeTextEditor:editor,createTextEditorDecorationType:disposable,onDidChangeActiveTextEditor:disposable,
      async showQuickPick(items) { picked.push(items.map(item => item.text)); return items[0]; } },
    commands:{registerCommand(id,handler) { commands.set(id,handler); return disposable(); },
      executeCommand(id,isCut) {
        assert.equal(id,'rocketbrain.desktop.copyEditorSelection');
        return isCut ? cut.done : copy.done;
      } }
  };
  registerDesktopEditorShortcuts(vscode,{subscriptions:[]});
  const call = name => commands.get('rocketbrain.editor.'+name)();
  const copying = call('copyWithHistory'), cutting = call('cutWithHistory'), choosing = call('pasteFromHistory');
  document.version++;
  editor.selections = [{isEqual(other) { return this === other; }}];
  cut.resolve('owned cut');
  await Promise.resolve();
  assert.deepEqual(picked,[]);
  copy.resolve('owned copy');
  await Promise.all([copying,cutting,choosing]);
  assert.deepEqual(picked,[['owned cut','owned copy']]);
  assert.deepEqual(editTexts,['owned cut']);

  const next = deferred();
  vscode.commands.executeCommand = () => next.done;
  const nextCut = call('cutWithHistory'), stalePicker = call('pasteFromHistory');
  vscode.window.activeTextEditor = {document:{version:1}};
  next.resolve('different owned cut');
  await Promise.all([nextCut,stalePicker]);
  assert.equal(picked.length,1);
});

test('desktop scratch creation refreshes the shared Project scratch tree before opening the file', async () => {
  const commands = new Map(), sequence = [];
  const disposable = () => ({ dispose() {} });
  const file = fsPath => ({ scheme: 'file', fsPath });
  const vscode = {
    ThemeColor: class {}, CodeActionKind: { RefactorRewrite: {} },
    Uri: { joinPath: (base, ...parts) => file(path.join(base.fsPath, ...parts)) },
    env: { clipboard: { readText: async () => '', writeText: async () => {} } },
    workspace: { onDidChangeTextDocument: disposable,
      fs: { async createDirectory() {}, async readDirectory() { return [['scratch.java', 1]]; }, async writeFile() { sequence.push('wrote'); } },
      async openTextDocument(uri) { return { uri }; } },
    languages: { registerCodeActionsProvider: disposable },
    window: { createTextEditorDecorationType: disposable, onDidChangeActiveTextEditor: disposable,
      async showTextDocument(document) { sequence.push('opened'); assert.equal(path.basename(document.uri.fsPath), 'scratch_1.java'); } },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return disposable(); },
      async executeCommand(id, request) {
        assert.equal(id, 'rocketbrain.desktop.newListPopup');
        assert.equal(request.title, 'New Scratch File');
        assert.equal(request.rows.length, 52);
        return request.rows.find(row => row.label === 'Java').id;
      } }
  };
  registerDesktopEditorShortcuts(vscode, { subscriptions: [], globalStorageUri: file(path.resolve('storage')) },
    { onScratchCreated: () => sequence.push('refreshed') });
  await commands.get('rocketbrain.editor.scratchFile')();
  assert.deepEqual(sequence, ['wrote', 'refreshed', 'opened']);
});

test('the installed clipboard proof requires isolation before sending any keys', async () => {
  const { exerciseOwnedClipboardProofs } = require('./desktop-native-copy-reference-020.cjs');
  await assert.rejects(exerciseOwnedClipboardProofs(undefined,'Java',undefined,undefined,{
    verifyClipboardIsolation:async () => ({ isolated:false, systemPaste:true })
  }),/not isolated/);
});
