'use strict';

// What the All tab of Search Everywhere asks the extension for: the files opened before, endpoints, texts, and rows of libraries
// (src/navigation.js; docs/desktop-05840-search-everywhere-sources.md).
const assert = require('node:assert/strict');
const test = require('node:test');
const { registerNavigation } = require('../src/navigation');

function fixture(names, recent) {
  const handlers = new Map(), uri = (path, scheme = 'file') => ({ scheme, path, fsPath: path, toString: () => `${scheme}://${path}` }), files = names.map(name => uri(`/work/src/demo/${name}`)), byText = new Map(files.map(file => [file.toString(), file]));
  const state = new Map([['rocketbrain.recentFiles', recent.map(name => `file:///work/src/demo/${name}`)]]); let symbols = async () => [], endpoints = [], front;
  class CancellationTokenSource { token = { isCancellationRequested: false }; cancel() { this.token.isCancellationRequested = true; } dispose() {} }
  const vscode = { FileType: { File: 1 }, SymbolKind: { Class: 4, Interface: 10, Enum: 9, Method: 5, Function: 11, Constructor: 8, Field: 7, Property: 6, Variable: 12, Constant: 14 }, CancellationTokenSource,
    Range: class Range { constructor(line, character, endLine, endCharacter) { this.start = { line, character }; this.end = { line: endLine, character: endCharacter }; } }, Disposable: { from: (...entries) => ({ dispose() { entries.forEach(entry => entry.dispose()); } }) },
    Uri: { parse: text => byText.get(text), from: value => ({ ...value, toString: () => `${value.scheme}:${value.path}` }), file: path => uri(path) },
    workspace: { isTrusted: true, workspaceFolders: [{ name: 'Work', uri: uri('/work') }], getWorkspaceFolder: of => of?.scheme === 'file' && of.path.startsWith('/work/') ? { name: 'Work' } : undefined, asRelativePath: of => of.path.replace(/^\/work\//u, ''),
      registerTextDocumentContentProvider: () => ({ dispose() {} }), findFiles: async () => files, fs: { stat: async () => ({ type: 1, size: 20 }), readFile: async () => Buffer.from('needle in a stack\n') } },
    window: { get activeTextEditor() { return front && { document: { uri: byText.get(`file:///work/src/demo/${front}`) } }; }, onDidChangeActiveTextEditor: () => ({ dispose() {} }), async showErrorMessage() {} }, extensions: { all: [] },
    commands: { registerCommand(id, handler) { handlers.set(id, handler); return { dispose() {} }; }, getCommands: async () => [], async executeCommand(id, ...args) { return id === 'vscode.executeWorkspaceSymbolProvider' ? symbols(...args) : id === 'rocketbrain.spring.endpointList' ? endpoints : handlers.get(id)?.(...args); } } };
  const navigation = registerNavigation(vscode, { workspaceState: { get: (name, usual) => state.get(name) ?? usual, update: async (name, value) => { state.set(name, value); } } }, { desktop: true }); let turn = 0;
  return { uri, files, vscode, dispose: () => navigation.dispose(), set symbols(value) { symbols = value; }, set endpoints(value) { endpoints = value; }, set front(value) { front = value; },
    ask: (query, more = {}) => handlers.get('rocketbrain.searchEverywhere.collect')({ sessionId: 'all', revision: turn++, query, tab: 'all', scope: 'project', isBrief: true, withText: true, withRecent: true, recentFirst: true, withEndpoints: true, ...more }) };
}
const labels = answer => answer.items.map(item => `${item.type} ${item.label}${item.recent ? ' *' : ''}`);

test('files opened before come first, in place of their class, and not the one in front', async t => {
  const f = fixture(['Shelf.java', 'Shelving.java', 'Books.java'], ['Books.java', 'Shelf.java']); t.after(() => f.dispose()); const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } };
  f.symbols = async () => [{ name: 'Shelf', kind: 4, containerName: 'demo', location: { uri: f.files[0], range } }, { name: 'shelfCount', kind: 5, containerName: 'Shelf', location: { uri: f.files[0], range } }];
  const found = labels(await f.ask('shel')); assert.equal(found[0], 'file Shelf.java *'); assert.equal(found.filter(text => text.startsWith('file Shelf.java')).length, 1); assert.equal(found.includes('symbol Shelf'), false); assert.ok(found.includes('symbol shelfCount') && found.includes('file Shelving.java'), found.join(' | '));
  const plain = labels(await f.ask('shel', { recentFirst: false })); assert.ok(plain.includes('symbol Shelf') && !plain.some(text => text.endsWith('*')), plain.join(' | '));
  assert.deepEqual(labels(await f.ask('')), ['file Books.java *', 'file Shelf.java *']); f.front = 'Books.java'; assert.deepEqual(labels(await f.ask('')), ['file Shelf.java *']); assert.deepEqual(labels(await f.ask('', { withRecent: false })), []);
});

test('an address finds the endpoints with it; texts come only when they are wanted', async t => {
  const f = fixture(['Books.java'], []); t.after(() => f.dispose()); f.endpoints = [{ name: 'GET /books/{id}', container: 'Books', uri: 'file:///work/src/demo/Books.java', range: { start: { line: 3, character: 2 }, end: { line: 3, character: 9 } } }];
  const [endpoint] = (await f.ask('books/{')).items; assert.deepEqual([endpoint.label, endpoint.kind], ['GET /books/{id}', 'endpoint']); assert.equal((await f.ask('books/{', { withEndpoints: false })).items.length, 0);
  assert.deepEqual((await f.ask('needle')).items.map(item => item.type), ['text']); assert.deepEqual((await f.ask('needle', { withText: false })).items, []);
});

test('a class of a library names its archive, one of the JDK says so', async t => {
  const f = fixture(['Books.java'], []); t.after(() => f.dispose()); const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } };
  f.symbols = async () => [{ name: 'KeyTool', kind: 4, containerName: 'sun.security', location: { uri: f.uri('/java.base/sun.security/KeyTool.class', 'jdt'), range } }, { name: 'KeyShelf', kind: 4, containerName: 'shop', location: { uri: f.uri('/shelf-1.2.jar/shop/KeyShelf.class', 'jdt'), range } }];
  assert.deepEqual((await f.ask('key')).items.filter(item => item.type === 'symbol'), []);
  const found = (await f.ask('key', { scope: 'all' })).items.filter(item => item.type === 'symbol'); assert.deepEqual(found.map(item => [item.label, item.external, item.module]).sort(), [['KeyShelf', true, 'shelf-1.2'], ['KeyTool', true, '< JDK >']]);
});
