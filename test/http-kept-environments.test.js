'use strict';

// Request files in the editor: how often the folder is searched for their environments, and that a file which is another one counts at once.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath } = require('node:url');
const { countedDisk, rename } = require('./helpers/counted-disk');
const { OLD } = require('../src/disk-events');
const { registerHttpTools } = require('../src/http/vscode');

class Position { constructor(line, character) { Object.assign(this, { line, character }); } translate(lines = 0, letters = 0) { return new Position(this.line + lines, this.character + letters); } }
class Range { constructor(a, b, c, d) { [this.start, this.end] = a instanceof Position ? [a, b] : [new Position(a, b), new Position(c, d)]; } }
const TEXT = 'GET http://{{host}}/a\n\n<> one.json\n<> two.json\n<> three.json\n\n###\nGET http://{{port}}/b\n', CHOICES = 'rocketbrain.http.environments.v1';

/** The real tools of the HTTP client over a real folder that counts its searches. */
function setup(t, files = {}, { exclude, ...options } = {}) {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-http-kept-'))), root = path.join(home, 'shop'); fs.mkdirSync(root); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ 'calls.http': TEXT, 'http-client.env.json': '{"dev":{"host":"near"}}', ...files })) { const file = path.join(root, ...name.split('/')); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  const view = countedDisk(root, options), documents = [], providers = {}, told = [], commands = new Map(), state = new Map([[CHOICES, { [path.join(root, 'calls.http').toLowerCase()]: 'dev' }]]), plain = { dispose() {} };
  const open = name => { const file = view.at(name); let text = fs.readFileSync(file, 'utf8');
    const document = { uri: view.uri(file), languageId: /\.http$/u.test(file) ? 'rocketbrain-http' : 'json', version: 1, isDirty: false, isClosed: false, getText: () => text, lineAt: line => ({ text: text.split('\n')[line] }), offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, one) => sum + one.length + 1, 0) + character,
      positionAt: offset => { const before = text.slice(0, offset).split('\n'); return new Position(before.length - 1, before.at(-1).length); }, type(next) { text = next; document.version++; document.isDirty = true; view.fire('typed', { document, contentChanges: [{}] }); }, close() { documents.splice(documents.indexOf(document), 1); document.isClosed = true; view.fire('closed', document); } };
    documents.push(document); return document; };
  const provider = kind => (selector, made) => { providers[kind] = made; return plain; }, thing = (...names) => class { constructor(...values) { names.forEach((name, index) => { this[name] = values[index]; }); } };
  const vscode = { Position, Range, Uri: { file: view.uri, parse: text => view.uri(fileURLToPath(text)) }, CompletionItem: thing('label', 'kind'), CompletionList: thing('items'), SnippetString: thing('value'), DocumentLink: thing('range', 'target'), Hover: thing('contents'), Location: thing('uri', 'range'), Diagnostic: thing('range', 'message'), MarkdownString: class { appendCodeblock(text) { this.code = text; } appendText() {} },
    CompletionItemKind: {}, DiagnosticSeverity: {}, CodeActionKind: {}, window: { showTextDocument: async () => ({}) }, env: {}, commands: { registerCommand: (name, run) => { commands.set(name, run); return plain; }, executeCommand: async name => { told.push(name); } },
    languages: { createDiagnosticCollection: () => ({ set: (uri, rows) => { providers.problems = rows.map(row => row.message); }, delete() {}, dispose() {} }), registerCompletionItemProvider: provider('completion'), registerDocumentSymbolProvider: () => plain, registerFoldingRangeProvider: () => plain, registerDefinitionProvider: provider('definition'), registerHoverProvider: provider('hover'), registerDocumentLinkProvider: provider('links'), registerCodeActionsProvider: () => plain },
    workspace: { ...view.workspace, isTrusted: true, textDocuments: documents, openTextDocument: async () => ({}), getWorkspaceFolder: () => view.workspace.workspaceFolders[0], getConfiguration: section => ({ get: name => section === 'files' && name === 'watcherExclude' ? exclude : undefined }), onDidOpenTextDocument: () => plain, onDidChangeTextDocument: view.on('typed'), onDidCloseTextDocument: view.on('closed') } };
  const context = { globalStorageUri: view.uri(path.join(home, 'own')), extensionPath: path.resolve(__dirname, '..'), workspaceState: { get: name => state.get(name), update: async (name, value) => { state.set(name, value); } } };
  const start = () => registerHttpTools(context, vscode, {}), tools = start(), document = open('calls.http'); t.after(() => tools.dispose());
  const names = async (from = tools) => { const { environments: { own, others }, problem } = await from.editorState(document.uri); return problem ?? [...own, ...others.map(item => `${item.name} in ${path.relative(root, item.folder).replaceAll('\\', '/')}`)].join(', '); };
  const hover = async () => (await providers.hover.provideHover(document, new Position(0, 14)))?.contents.code;
  // What a window that has just been opened would say.
  const both = async expected => { assert.equal(await names(), expected); const own = { ...providers }, other = start(); assert.equal(await names(other), expected); other.dispose(); Object.assign(providers, own); };
  return { ...view, both, commands, document, hover, names, open, providers, root, told, tools };
}
const settle = time => new Promise(resolve => { setTimeout(resolve, time); });

test('typing, completing and looking at a request file search the folder once and read its environment once', async t => {
  const { document, hover, names, providers, searches } = setup(t, { 'far/http-client.env.json': '{"stage":{}}' }), read = t.mock.method(fs.promises, 'readFile'); assert.equal(await names(), 'dev, stage in far'); assert.equal(searches.length, 1); assert.equal(read.mock.callCount(), 2);
  for (let turn = 1; turn <= 10; turn++) { document.type(`${TEXT}# ${turn}\n`); assert.equal(await names(), 'dev, stage in far'); } assert.equal(read.mock.callCount(), 2, 'the bar over the text reads nothing again');
  for (let turn = 0; turn < 5; turn++) { const { items } = await providers.completion.provideCompletionItems(document, new Position(0, 13)); assert.ok(items.some(item => item.label === 'host')); assert.equal(await hover(), 'host = near'); assert.equal((await providers.links.provideDocumentLinks(document)).length, 0); }
  await settle(400); assert.ok(providers.problems.some(text => text.includes('port'))); assert.ok(!providers.problems.some(text => text.includes('host'))); assert.equal(searches.length, 1);
});

test('the marks under names without a value follow an environment file that another program writes', async t => {
  const { disk, document, providers } = setup(t), until = async (...names) => { const marked = () => ['host', 'port'].filter(name => providers.problems?.some(text => text.includes(name))); for (let turn = 0; turn < 80 && (!providers.problems || marked().join() !== names.join()); turn++) await settle(25); assert.deepEqual(marked(), names); };
  document.type(TEXT); await until('port'); disk.write('http-client.env.json', '{"dev":{"host":"near","port":"far:80"}}'); await until(); disk.write('http-client.env.json', '{"dev":{}}'); await until('host', 'port');
});

test('an environment file that comes, goes or moves counts at the next request, whoever did it', async t => {
  const { app, both, disk, searches, told } = setup(t); await both('dev');
  for (const by of [app, disk]) {
    by.write('far/http-client.env.json', '{"stage":{}}'); await both('dev, stage in far'); by.move('far/http-client.env.json', 'near/http-client.private.env.json'); await both('dev, stage in near');
    by.move('near', 'other'); await both('dev, stage in other'); by.remove('other'); await both('dev');
    by.write('build/http-client.env.json', '{"made":{}}'); await both('dev'); by.remove('build');
  }
  assert.ok(told.includes('rocketbrain.desktop.http.changed'), 'the bar over the text is told');
  const before = searches.length; disk.write('node_modules/a/index.js'); disk.write('.git/index.lock'); disk.write('calls.http', TEXT); await both('dev'); assert.equal(searches.length, before + 1, 'only the window that has just been opened searches');
});

test('a changed, an unsaved and a broken environment file count at once', async t => {
  const { at, both, disk, hover, names, open } = setup(t); assert.equal(await hover(), 'host = near'); disk.write('http-client.env.json', '{"dev":{"host":"over"}}'); assert.equal(await hover(), 'host = over');
  fs.writeFileSync(at('http-client.env.json'), '{"dev":{"host":"none"}}'); fs.utimesSync(at('http-client.env.json'), new Date(), new Date(Date.now() + 2000)); assert.equal(await hover(), 'host = none', 'also before the editor hears of it');
  const environment = open('http-client.env.json'); environment.type('{"dev":{"host":"typed"},"late":{}}'); assert.equal(await hover(), 'host = typed'); await both('dev, late'); environment.type('{"dev":'); assert.match(await names(), /no valid JSON/u); environment.type('{}'); assert.equal(await hover(), undefined); await both('');
});

test('the list is asked for again when the folders or their excluded files are others, and always when nobody watches', async t => {
  const { fire, names, searches } = setup(t); await names(); fire('folders', {}); await names(); assert.equal(searches.length, 2); fire('configuration', { affectsConfiguration: name => name === 'files.exclude' }); await names(); fire('configuration', { affectsConfiguration: () => false }); await names(); assert.equal(searches.length, 3);
  const blind = setup(t, {}, { isWatched: false }); await blind.names(); fs.mkdirSync(path.join(blind.root, 'far')); fs.writeFileSync(path.join(blind.root, 'far', 'http-client.env.json'), '{"stage":{}}'); assert.equal(await blind.names(), 'dev, stage in far'); assert.equal(blind.searches.length, 2);
});

test('environments that the import of a Postman collection writes are listed at once', async t => {
  const { at, commands, names } = setup(t, { 'shop.json': JSON.stringify({ info: { name: 'Shop' }, item: [{ name: 'A', request: { method: 'GET', url: 'http://shop.test/a' } }] }), 'values.json': JSON.stringify({ name: 'post', values: [{ key: 'host', value: 'far', enabled: true }] }) }); assert.equal(await names(), 'dev'); fs.mkdirSync(at('far'));
  await commands.get('rocketbrain.http.importPostman')({ collection: at('shop.json'), environment: at('values.json'), folder: at('far') }); assert.equal(await names(), 'dev, post in far', 'before the editor hears of the files');
});

test('of a project on a network share, where not everything is told, no list and no services are kept', async t => {
  const { at, fire, hover, names, root, tools, uri, workspace } = setup(t, { 'rpc.http': 'GRPC 127.0.0.1:1/shop.Stock/New\n\n{}\n' }), share = file => ({ ...uri(file), authority: 'server' }), file = at('far/http-client.env.json'); workspace.workspaceFolders[0].uri = share(root);
  const run = async () => { const { id, task } = await tools.open({ name: 'rpc', file: path.join(root, 'rpc.http') }); await task(new AbortController().signal); return tools.service.content(id, 1).error; };
  assert.equal(await names(), 'dev'); assert.match(await run(), /No \.proto file/u); fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, '{"stage":{}}'); fs.writeFileSync(at('far/shop.proto'), 'syntax = "proto3";\npackage shop;\nmessage Row { string name = 1; }\nservice Stock { rpc Old (Row) returns (Row); }\n'); for (const made of [file, at('far/shop.proto')]) fire('disk new', share(made));
  assert.equal(await names(), 'dev, stage in far'); assert.match(await run(), /has no method New/u); const text = fs.readFileSync(at('far/shop.proto'), 'utf8'); fs.rmSync(path.dirname(file), { recursive: true }); assert.equal(await names(), 'dev'); assert.equal(await hover(), 'host = near');
  assert.match(await run(), /No \.proto file/u); fs.writeFileSync(at('late.proto'), text); assert.match(await run(), /has no method New/u, 'and nobody told of this one');
});

test('a file that was away while the folder was searched is found once its change is told', async t => {
  const { at, disk, fire, names, searches, uri } = setup(t, { 'far/http-client.env.json': '{"stage":{}}' }), file = at('far/http-client.env.json'); rename(file, `${file}.old`); assert.equal(await names(), 'dev'); rename(`${file}.old`, file); fire('disk changed', uri(file)); assert.equal(await names(), 'dev, stage in far');
  assert.equal(searches.length, 2); disk.write('far/http-client.env.json', '{"stage":{},"more":{}}'); assert.equal(await names(), 'dev, stage in far, more in far'); assert.equal(searches.length, 2, 'one that is listed is only read'); fire('disk changed', uri(at('far'))); await names(); assert.equal(searches.length, 3);
});

test('a hover, a completion, the check and the links of many answers look at the environment once each, and read it only once', async t => {
  const { at, document, hover, providers } = setup(t, { '1.json': '{}' }), read = t.mock.method(fs.promises, 'readFile'), stat = t.mock.method(fs.promises, 'stat'), direct = t.mock.method(fs, 'readFileSync'), counts = () => { const isIt = ({ arguments: [file] }) => path.basename(String(file)) === 'http-client.env.json', found = [read, stat, direct].map(item => item.mock.calls.filter(isIt).length); for (const item of [read, stat, direct]) item.mock.resetCalls(); return found; };
  assert.equal(await hover(), 'host = near'); assert.equal(counts()[0], 1); const looks = async run => { await run(); const [reads, stats, others] = counts(); assert.deepEqual([reads, others], [0, 0], 'read again'); return stats; }, once = await looks(hover); assert.equal(await looks(() => providers.completion.provideCompletionItems(document, new Position(0, 13))), once);
  // A name without a variable asks for no environment, and those with one ask together.
  const answers = name => `GET http://{{host}}/a\n\n${Array.from({ length: 60 }, (_, index) => `<> ${name(index)}\n`).join('')}`, links = async () => (await providers.links.provideDocumentLinks(document)).length;
  document.type(answers(index => `${index}.json`)); await settle(400); counts(); let found; assert.equal(await looks(async () => { found = await links(); }), 0); assert.equal(found, 1);
  document.type(answers(index => `{{host}}-${index}.json`)); fs.writeFileSync(at('near-3.json'), '{}'); await settle(400); counts(); assert.equal(await looks(async () => { found = await links(); }), once); assert.equal(found, 1);
});

test('environments and services where files.watcherExclude names their folder count some seconds later, and what is read at once', async t => {
  const proto = name => `syntax = "proto3";\npackage shop;\nmessage Row { string name = 1; }\nservice Stock { rpc ${name} (Row) returns (Row); }\n`, late = async (ask, wanted) => { for (let turn = 0; turn < 200; turn++) { const found = await ask(); if (wanted.test(found)) return; await settle(5); } assert.match(await ask(), wanted); };
  const { at, names, root, searches, tools } = setup(t, { 'rpc.http': 'GRPC 127.0.0.1:1/shop.Stock/New\n\n{}\n', 'in/shop.proto': proto('Old'), 'in/http-client.env.json': '{"stage":{}}' }, { exclude: { '**/in/**': true } }), clock = { now: Date.now() }; t.mock.method(Date, 'now', () => clock.now);
  const run = async () => { const { id, task } = await tools.open({ name: 'rpc', file: path.join(root, 'rpc.http') }); await task(new AbortController().signal); return tools.service.content(id, 1).error; };
  assert.equal(await names(), 'dev, stage in in'); assert.match(await run(), /has no method New/u); const before = searches.length; fs.writeFileSync(at('in/http-client.env.json'), '{"other":{}}'); assert.equal(await names(), 'dev, other in in');
  fs.mkdirSync(at('in/deep')); fs.writeFileSync(at('in/deep/http-client.env.json'), '{"late":{}}'); fs.writeFileSync(at('in/shop.proto'), proto('New')); await names(); assert.equal(searches.length, before); clock.now += OLD; await late(names, /late in in\/deep/u); await late(run, /^(?!.*has no method)/u);
});

test('a search that something overtook is not kept', async t => {
  const { disk, names, searches } = setup(t), early = names(); assert.equal(searches.length, 1); disk.write('far/http-client.env.json', '{"stage":{}}'); await early; assert.equal(await names(), 'dev, stage in far'); assert.equal(searches.length, 2);
});

test('the services of .proto files are read once for the runs, and again after an edit that is not saved and a moved folder', async t => {
  const proto = methods => `syntax = "proto3";\npackage shop;\nmessage Row { string name = 1; }\nservice Stock { ${methods.map(name => `rpc ${name} (Row) returns (Row);`).join(' ')} }\n`;
  const { disk, fire, open, root, searches, tools } = setup(t, { 'rpc.http': 'GRPC 127.0.0.1:1/shop.Stock/New\n\n{}\n', 'api/shop.proto': proto(['Old']) }), file = path.join(root, 'rpc.http'), found = () => searches.filter(item => item.pattern.includes('proto')).length;
  const run = async () => { const { id, task } = await tools.open({ name: 'rpc', file }); await task(new AbortController().signal); return tools.service.content(id, 1).error; };
  assert.match(await run(), /New/u); disk.write('.idea/httpRequests/answer.json'); disk.write('calls.http', TEXT); const unknown = await run(); assert.match(unknown, /New/u); assert.equal(found(), 1);
  const document = open('api/shop.proto'); document.type(proto(['Old', 'New'])); assert.notEqual(await run(), unknown, 'the method is known now'); assert.equal(found(), 2); document.close(); assert.equal(await run(), unknown); disk.move('api', 'build'); assert.match(await run(), /No \.proto file/u);
  await run(); const before = found(); fire('folders', {}); await run(); assert.equal(found(), before + 1, 'other folders');
});
