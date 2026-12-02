'use strict';

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { registerNavigation } = require('../src/navigation');

function fixture() {
  const handlers = new Map(), opened = [], calls = [];
  const source = { scheme: 'file', path: '/work/src/Main.java', fsPath: '/work/src/Main.java',
    toString: () => 'file:///work/src/Main.java' };
  const state = new Map([['rocketbrain.recentFiles', [source.toString()]]]);
  let symbols = async () => [];
  class CancellationTokenSource {
    token = { isCancellationRequested: false };
    cancel() { this.token.isCancellationRequested = true; }
    dispose() {}
  }
  const vscode = {
    FileType: { File: 1 },
    SymbolKind: { Class: 4, Interface: 10, Enum: 9, Method: 5, Function: 11, Constructor: 8,
      Field: 7, Property: 6, Variable: 12, Constant: 14 },
    Range: class Range { constructor(line, character, endLine, endCharacter) {
      this.start = { line, character }; this.end = { line: endLine, character: endCharacter };
    } },
    CancellationTokenSource,
    Disposable: { from: (...entries) => ({ dispose() { entries.forEach(entry => entry.dispose()); } }) },
    Uri: {
      parse(value) { return value === source.toString() ? source : undefined; },
      from: value => ({ ...value, toString: () => `${value.scheme}:${value.path}` }),
      file: fsPath => ({ scheme: 'file', fsPath, path: fsPath, toString: () => `file://${fsPath}` }),
    },
    workspace: {
      isTrusted: false, workspaceFolders: [{ name: 'Work', uri: { scheme: 'file', fsPath: '/work' } }],
      getWorkspaceFolder: uri => uri?.path?.startsWith('/work/') ? { name: 'Work' } : undefined,
      asRelativePath: uri => uri.path.replace(/^\/work\//, ''),
      registerTextDocumentContentProvider: () => ({ dispose() {} }),
      findFiles: async (_include, _exclude, _max, token) => {
        calls.push(['findFiles']); return token?.isCancellationRequested ? [] : [source];
      },
      fs: {
        stat: async () => ({ type: 1, size: 35 }),
        readFile: async () => Buffer.from('class Main { // needle\n void go() {}\n}\n'),
      },
    },
    window: {
      activeTextEditor: undefined,
      onDidChangeActiveTextEditor: () => ({ dispose() {} }),
      async showTextDocument(uri, options) { opened.push([uri, options]); },
      async showErrorMessage(message) { calls.push(['error', message]); },
    },
    extensions: { all: [] },
    commands: {
      registerCommand(id, handler) { handlers.set(id, handler); return { dispose() { handlers.delete(id); } }; },
      getCommands: async () => [],
      executeCommand(id, ...args) {
        if (id === 'vscode.executeWorkspaceSymbolProvider') return symbols(...args);
        if (handlers.has(id)) return handlers.get(id)(...args);
        throw Error(`Unknown command ${id}`);
      },
    },
  };
  const context = { workspaceState: {
    get: (key, fallback) => state.get(key) ?? fallback,
    update: async (key, value) => { state.set(key, value); },
  } };
  return { vscode, context, handlers, opened, calls, source, setSymbols: fn => { symbols = fn; } };
}

test('popup bridge starts with recent files and opens only a current result', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const open = f.handlers.get('rocketbrain.searchEverywhere.openResult');
  const close = f.handlers.get('rocketbrain.searchEverywhere.closeSession');
  const recent = await collect({ sessionId: 'popup:1', revision: 0, query: '', tab: 'all', scope: 'project' });
  assert.equal(recent.recent, true);
  assert.equal(recent.items[0].label, 'Main.java');
  const files = await collect({ sessionId: 'popup:1', revision: 1, query: 'Main', tab: 'files', scope: 'project' });
  assert.equal(files.items[0].type, 'file');
  await assert.rejects(open({ sessionId: 'popup:1', id: recent.items[0].id }), /changed/);
  await open({ sessionId: 'popup:1', id: files.items[0].id });
  assert.equal(f.opened[0][0], f.source);
  close('popup:1');
  await assert.rejects(open({ sessionId: 'popup:1', id: files.items[0].id }), /changed/);
  navigation.dispose();
});

test('popup Text tab returns bounded line matches and type filters are applied before opening', async () => {
  const f = fixture();
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const text = await collect({ sessionId: 'popup:2', revision: 0, query: 'needle', tab: 'text', scope: 'project',
    fileTypes: ['java'] });
  assert.equal(text.items[0].type, 'text');
  assert.equal(text.items[0].description, 'src/Main.java:1');
  assert.match(text.items[0].preview, /needle/);
  await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: 'popup:2', id: text.items[0].id });
  assert.equal(f.opened[0][1].selection.start.line, 0);
  const filtered = await collect({ sessionId: 'popup:2', revision: 1, query: 'needle', tab: 'text', scope: 'project',
    fileTypes: ['sql'] });
  assert.deepEqual(filtered.items, []);
  navigation.dispose();
});

test('older symbol searches cannot overwrite a newer popup revision or reopen their results', async () => {
  const f = fixture();
  let releaseOld;
  f.setSymbols(term => term === 'old' ? new Promise(resolve => { releaseOld = resolve; }) : [
    { name: 'NewThing', kind: f.vscode.SymbolKind.Class, location: { uri: f.source, range: { start: { line: 1 } } } }
  ]);
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const old = collect({ sessionId: 'popup:3', revision: 0, query: 'old', tab: 'symbols', scope: 'project' });
  await flush();
  const current = await collect({ sessionId: 'popup:3', revision: 1, query: 'New', tab: 'symbols', scope: 'project' });
  assert.equal(current.items[0].label, 'NewThing');
  releaseOld([{ name: 'OldThing', kind: f.vscode.SymbolKind.Class, location: { uri: f.source, range: {} } }]);
  assert.equal((await old).stale, true);
  await f.handlers.get('rocketbrain.searchEverywhere.openResult')({ sessionId: 'popup:3', id: current.items[0].id });
  navigation.dispose();
});

test('slash settings and Plugins results keep their destination when selected', async () => {
  const f = fixture(), destinations = [];
  f.handlers.set('workbench.action.openSettings', query => destinations.push(['setting', query]));
  f.handlers.set('rocketbrain.desktop.settingsDialog', options => destinations.push(['dialog', options]));
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  const collect = f.handlers.get('rocketbrain.searchEverywhere.collect');
  const open = f.handlers.get('rocketbrain.searchEverywhere.openResult');
  const settings = await collect({ sessionId: 'popup:4', revision: 0, query: '/editor.fontSize', tab: 'all', scope: 'project' });
  assert.equal(settings.items[0].label, 'editor.fontSize');
  await open({ sessionId: 'popup:4', id: settings.items[0].id });
  assert.deepEqual(destinations[0], ['setting', '@id:editor.fontSize']);
  const plugins = await collect({ sessionId: 'popup:4', revision: 1, query: '/plugins', tab: 'all', scope: 'project' });
  assert.equal(plugins.items[0].type, 'plugins');
  await open({ sessionId: 'popup:4', id: plugins.items[0].id });
  assert.deepEqual(destinations[1], ['dialog', { page: 'plugins' }]);
  navigation.dispose();
});

test('Desktop Search Everywhere and direct class/action entry commands use one popup', async () => {
  const f = fixture(), tabs = [];
  f.handlers.set('rocketbrain.desktop.searchEverywhereDialog', options => tabs.push(options.tab));
  const navigation = registerNavigation(f.vscode, f.context, { desktop: true });
  for (const command of ['rocketbrain.searchEverywhere', 'rocketbrain.goToClass', 'rocketbrain.findAction']) {
    await f.handlers.get(command)();
  }
  assert.deepEqual(tabs, ['all', 'classes', 'actions']);
  navigation.dispose();
});
