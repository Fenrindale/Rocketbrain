'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { countedDisk } = require('./helpers/counted-disk');

// Completion of a bean name in @Qualifier, through what the extension registers and over real folders. Searches, files read, questions to the
// Java engine and runs of the compiler are counted. Only the compiler itself is a stand-in: it finds the marked injection and the components.

const read = [], runs = [], { readFileSync } = fs, readLater = fs.promises.readFile;
fs.readFileSync = (file, ...rest) => { read.push(String(file)); return readFileSync(file, ...rest); };
fs.promises.readFile = (file, ...rest) => { read.push(String(file)); return readLater(file, ...rest); };
let hold = () => undefined;
require('../src/java/signature-compiler').analyzeJavaSources = async ({ sources, inspection, cancellation }) => {
  const run = { isCancelled: false }; runs.push(run);
  await hold();
  run.isCancelled = Boolean(cancellation?.isCancellationRequested);
  if (run.isCancelled) throw Error('Compiler inspection cancelled.');
  const text = sources.find(source => source.uri === inspection.uri).text, broken = sources.find(source => source.text.includes('broken'));
  const declarations = sources.flatMap(({ uri, text }) => [...text.matchAll(/@Component\("\w+"\) class (\w+) implements Port/gu)].map(match => ({ uri, kind: 'component', type: `shop.${match[1]}`, owner: `shop.${match[1]}`, start: 0, end: text.length })));
  return { errors: broken ? [{ message: 'missing symbol' }] : [], validateClasspath() {}, springQualifier: { site: { owner: 'shop.Till', name: 'port', origin: 'field', type: 'shop.Port', annotationStart: text.lastIndexOf('@Qualifier', inspection.start) }, declarations } };
};
const { registerJavaSourceAnalysis } = require('../src/java/source-analysis-vscode');

const SOURCES = 'app/src/main/java/shop/', TILL = `${SOURCES}Till.java`;
const component = (name, bean) => `package shop;\nimport org.springframework.stereotype.Component;\n@Component("${bean}") class ${name} implements Port {}\n`;
const till = (name, body = '') => `package shop;\nimport org.springframework.stereotype.Component;\nimport org.springframework.beans.factory.annotation.*;\n@Component class Till {\n  @Autowired @Qualifier("${name}|") Port port;\n${body}}\n`;

/** What takes every call and has every part: the other features of the module only register themselves here. */
const anything = () => new Proxy(function () {}, { get: (_target, name) => name === Symbol.toPrimitive ? () => '' : name === 'then' ? undefined : anything(), apply: () => anything(), construct: () => anything() });
const over = parts => new Proxy(parts, { get: (target, name) => name in target ? target[name] : anything() });
class CancellationTokenSource {
  constructor() { const listeners = new Set(); this.token = { isCancellationRequested: false, onCancellationRequested: run => { listeners.add(run); return { dispose: () => listeners.delete(run) }; } }; this.listeners = listeners; }
  cancel() { this.token.isCancellationRequested = true; for (const run of this.listeners) run(); }
  dispose() {}
}

function started(t, { isWatched = true, files = {}, folder = 'shop', watcherExclude } = {}) {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rb-qualifier-kept-')), root = path.join(base, folder), jar = path.join(base, 'libs', 'spring.jar');
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const disk = countedDisk(root, { isWatched });
  put(jar, 'one'); fs.mkdirSync(disk.at('app/target/classes/shop'), { recursive: true });
  for (const [name, text] of Object.entries({ [TILL]: till('').replace('|', ''), [`${SOURCES}Port.java`]: 'package shop;\ninterface Port {}\n', [`${SOURCES}Red.java`]: component('Red', 'red'), [`${SOURCES}Blue.java`]: component('Blue', 'blue'), ...files })) put(disk.at(name), text);
  const providers = [], heard = new Set(), engine = new Set(), on = set => run => { set.add(run); return { dispose: () => set.delete(run) }; }, asked = [];
  const document = name => { let text = readFileSync(disk.at(name), 'utf8'); const file = disk.at(name), uri = disk.uri(file), open = { uri, fileName: file, languageId: 'java', version: 1, isClosed: false, isDirty: false, getText: () => text, offsetAt: at => at, positionAt: at => at,
    edit(next) { text = next; open.version++; open.isDirty = true; }, save() { fs.writeFileSync(file, text); open.isDirty = false; disk.fire('saved', open); }, close() { open.isClosed = true; disk.workspace.textDocuments.splice(disk.workspace.textDocuments.indexOf(open), 1); disk.fire('closed', open); } }; disk.workspace.textDocuments.push(open); return open; };
  Object.assign(disk.workspace, { createFileSystemWatcher: undefined, ...disk.workspace, isTrusted: true, textDocuments: [], onDidSaveTextDocument: disk.on('saved'), onDidCloseTextDocument: disk.on('closed'), getWorkspaceFolder: () => disk.workspace.workspaceFolders[0], getConfiguration: () => ({ get: (key, fallback) => key === 'watcherExclude' ? watcherExclude : fallback }), asRelativePath: uri => path.basename(uri.fsPath) });
  const app = { name: 'app', root: disk.at('app'), uri: disk.uri(disk.at('app')).toString(), compliance: '21', sourceRoots: [{ path: disk.at('app/src/main/java') }] };
  const project = { jars: [jar], pid: 7, isRunning: true }, state = () => ({ state: 'running', ready: true, javaHome: path.join(base, 'jdk'), runtimeIdentity: 'one' });
  const java = over({ start: async () => state(), getState: state, engineProcess: () => ({ pid: project.pid }), onDidChangeProjects: on(engine),
    async requestWorkspaceCommand(command) { asked.push(command); await project.answering?.(); return { classpaths: [disk.at('app/target/classes'), ...project.jars], modulepaths: [] }; },
    workbench: { getSnapshot: () => ({ projects: [structuredClone(app)] }), onDidChange: on(heard) },
    spring: { runtime: { snapshot: () => null }, qualifierInputs: async () => ({ scopedProperties: [], options: { activeProfiles: [], properties: {}, basePackages: [], closedWorld: false, parameterNames: false }, valid: () => true }) } });
  const vscode = over({ workspace: over(disk.workspace), CancellationTokenSource, Uri: { parse: text => disk.uri(fileURLToPath(text)), file: disk.uri }, RelativePattern: class { constructor(folder, pattern) { this.base = folder.fsPath; this.pattern = pattern; } },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: { Value: 11 }, EventEmitter: class { event = () => ({ dispose() {} }); fire() {} dispose() {} },
    languages: over({ registerCompletionItemProvider: (_selector, provider, ...triggers) => { providers.push([provider, triggers]); return { dispose() {} }; } }) });
  const service = registerJavaSourceAnalysis({ storageUri: { fsPath: path.join(base, 'storage') }, globalStorageUri: { fsPath: base }, subscriptions: [], workspaceState: over({}), globalState: over({}) }, vscode, { java });
  const provider = providers.find(([, triggers]) => triggers.length === 1 && triggers[0] === '"')[0];
  t.after(async () => { hold = () => undefined; await service.dispose?.(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }); });
  const editor = document(TILL);
  /** The bean names in the list with the caret at |. */
  const list = async (marked, token, open = editor) => { open.edit(marked.replace('|', '')); return (await provider.provideCompletionItems(open, marked.indexOf('|'), token)).map(item => item.label); };
  const counts = () => ({ searches: disk.searches.splice(0).length, read: read.splice(0).filter(file => file.startsWith(root)).length, runs: runs.splice(0).length });
  read.length = 0; runs.length = 0;
  return { disk, list, counts, editor, document, project, jar, put, tell: name => { for (const run of name === 'engine' ? engine : heard) run('done'); } };
}
const NOTHING = { searches: 0, read: 0, runs: 0 };

test('typing the name asks the compiler once, and reads and searches nothing any more', async t => {
  const shop = started(t);
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  const first = shop.counts();
  assert.deepEqual([first.searches, first.runs], [1, 1]);
  for (const [name, names] of [['r', ['red']], ['re', ['red']], ['red', ['red']], ['x', []], ['b', ['blue']], ['', ['blue', 'red']]]) assert.deepEqual(await shop.list(till(name)), names);
  assert.deepEqual(shop.counts(), NOTHING);
});

test('a source that came, went, moved, was saved or changed on the disk counts at the next key', async t => {
  const shop = started(t);
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  for (const by of [shop.disk.disk, shop.disk.app]) {
    by.write(`${SOURCES}Green.java`, component('Green', 'green'));
    assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
    by.move(`${SOURCES}Green.java`, `${SOURCES}more/Green.java`);
    assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
    // Of a folder only the folder is told.
    by.move(`${SOURCES}more`, 'aside');
    assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
    by.move('aside', `${SOURCES}more`);
    assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
    by.remove(`${SOURCES}more`);
    assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  }
  shop.disk.disk.write(`${SOURCES}Red.java`, component('Red', 'ruby'));
  assert.deepEqual(await shop.list(till('')), ['blue', 'ruby']);
});

test('another file that is edited and not saved leaves nothing to offer, and its saved text counts afterwards', async t => {
  const shop = started(t);
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  const red = shop.document(`${SOURCES}Red.java`);
  red.edit(component('Red', 'rose')); shop.counts();
  for (let key = 0; key < 4; key++) assert.deepEqual(await shop.list(till('r'.repeat(key % 2))), []);
  assert.deepEqual(shop.counts(), NOTHING);
  red.save();
  assert.deepEqual(await shop.list(till('')), ['blue', 'rose']);
  red.edit(component('Red', 'rust')); assert.deepEqual(await shop.list(till('')), []);
  red.isDirty = false; // The editor is about to read the file anew.
  assert.deepEqual(await shop.list(till('')), []);
  red.edit(component('Red', 'rose')); red.isDirty = false;
  assert.deepEqual(await shop.list(till('')), ['blue', 'rose']);
});

test('an edit beside the name asks the compiler again but searches for no file, and saving the file changes nothing in the list', async t => {
  const shop = started(t);
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  shop.counts();
  assert.deepEqual(await shop.list(till('r', '  int sum;\n')), ['red']);
  const { searches, runs: asked } = shop.counts();
  assert.deepEqual([searches, asked], [0, 1]);
  shop.editor.save();
  assert.deepEqual(await shop.list(till('b', '  int sum;\n')), ['blue']);
  assert.deepEqual(shop.counts(), NOTHING);
  assert.deepEqual(await shop.list(till('b', '  int sum, more;\n')), ['blue']);
  assert.deepEqual(shop.counts().searches, 1, 'the saved file is another one on the disk');
});

test('code that does not compile offers nothing, without a run for each key, until something changed', async t => {
  const shop = started(t, { files: { [`${SOURCES}Bad.java`]: 'package shop;\nclass Bad { broken x; }\n' } });
  assert.deepEqual(await shop.list(till('')), []);
  shop.counts();
  for (const name of ['r', 're', '']) assert.deepEqual(await shop.list(till(name)), []);
  assert.deepEqual(shop.counts(), NOTHING);
  shop.disk.app.write(`${SOURCES}Bad.java`, 'package shop;\nclass Bad {}\n');
  // Written by the app over a file that was there: the watcher tells it.
  shop.disk.fire('disk changed', shop.disk.uri(shop.disk.at(`${SOURCES}Bad.java`)));
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
});

test('compiled classes, libraries, the projects and the engine: when one is another one the compiler is asked again', async t => {
  const shop = started(t), again = async (expected, message) => { assert.deepEqual(await shop.list(till('')), ['blue', 'red']); assert.equal(shop.counts().runs, expected, message); };
  await again(1); await again(0);
  shop.disk.disk.write('app/target/classes/shop/Red.class', 'x'); await again(1, 'a class file'); await again(0);
  shop.disk.disk.move('app/target/classes', 'app/target/old'); await again(1, 'the folder of the class files');
  shop.disk.disk.move('app/target/old', 'app/target/classes'); await again(1); await again(0);
  shop.put(shop.jar, 'another one'); await again(1, 'a library outside of the workspace, of which nobody tells'); await again(0);
  shop.tell('model'); await again(1, 'the projects');
  shop.tell('engine'); await again(1, 'the classpath, as the engine tells it');
  shop.project.pid = 8; await again(1, 'another engine'); await again(0);
  shop.disk.disk.write('app/notes.txt', 'x'); shop.disk.disk.write('app/notes.txt', 'y'); await again(1, 'what comes may be a folder'); shop.disk.disk.write('app/notes.txt', 'z'); await again(0);
});

test('the keys typed while the compiler is at work wait for the same run, also when the first request is given up', async t => {
  const shop = started(t); let go; const gate = new Promise(resolve => { go = resolve; });
  hold = () => gate;
  const token = { isCancellationRequested: false }, first = shop.list(till('r'), token);
  while (!runs.length) await new Promise(setImmediate);
  token.isCancellationRequested = true;
  const second = shop.list(till('re'));
  go();
  assert.deepEqual(await first, []);
  assert.deepEqual(await second, ['red']);
  assert.equal(shop.counts().runs, 1);
});

test('a run is stopped when another place is asked for, and a file saved meanwhile does not leave the list empty', async t => {
  const shop = started(t); let go = () => undefined;
  const wait = () => { const gate = new Promise(resolve => { go = resolve; }); hold = () => gate; }, begun = async count => { while (runs.length < count) await new Promise(setImmediate); };
  wait();
  const first = shop.list(till('r')); await begun(1);
  const free = go; wait();
  const second = shop.list(till('r', '  int sum;\n')); await begun(2);
  free(); go();
  assert.deepEqual([await first, await second], [[], ['red']]);
  assert.deepEqual(runs.map(run => run.isCancelled), [true, false]);
  wait(); runs.length = 0;
  const third = shop.list(till('b', '  int more;\n')); await begun(1);
  shop.editor.save(); go(); await third;
  hold = () => undefined;
  assert.deepEqual(await shop.list(till('b', '  int more;\n')), ['blue']);
});

test('a search that was stopped says nothing of the sources', async t => {
  const shop = started(t), { workspace } = shop.disk, find = workspace.findFiles; let isSearching;
  // As Code OSS answers a search whose token is cancelled: with no file at all.
  const stopNext = () => { const begun = new Promise(resolve => { isSearching = resolve; });
    workspace.findFiles = (_include, _exclude, _most, token) => { workspace.findFiles = find; isSearching(); return new Promise(resolve => { token.onCancellationRequested(() => resolve([])); }); }; return begun; };
  shop.project.answering = () => new Promise(resolve => { setTimeout(resolve, 15); });
  let begun = stopNext();
  const first = shop.list(till('')); await begun;
  assert.deepEqual([await shop.list(till('', '  int sum;\n')), await first], [['blue', 'red'], []], 'another place is asked for');
  assert.deepEqual(await shop.list(till('b', '  int sum;\n')), ['blue']);
  shop.tell('model'); begun = stopNext();
  const last = shop.list(till('')); await begun;
  shop.editor.close(); assert.deepEqual(await last, []);
  assert.deepEqual(await shop.list(till(''), undefined, shop.document(TILL)), ['blue', 'red'], 'the file is closed and opened again');
});

test('a search that failed is made again after a while, and sources that cannot be read by the compiler are not', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const shop = started(t), { workspace } = shop.disk, find = workspace.findFiles;
  workspace.findFiles = async () => { workspace.findFiles = find; throw Error('The search could not be started.'); };
  assert.deepEqual(await shop.list(till('')), []);
  assert.deepEqual(await shop.list(till('r')), []); assert.equal(shop.counts().searches, 0, 'not at every key');
  t.mock.timers.tick(10000);
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  shop.disk.disk.write('app/src/main/java/module-info.java', 'module shop {}\n');
  assert.deepEqual(await shop.list(till('')), []); shop.counts();
  t.mock.timers.tick(60000);
  assert.deepEqual(await shop.list(till('r')), []); assert.deepEqual(shop.counts(), NOTHING);
});

test('a project in a folder that is called as one the search leaves out, and what the user hides or shows', async t => {
  const shop = started(t, { folder: 'dist' }), { disk } = shop, above = path.dirname(path.dirname(disk.at('app')));
  disk.workspace.workspaceFolders = [{ name: 'all', uri: disk.uri(above), index: 0 }];
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  disk.disk.write(`${SOURCES}Green.java`, component('Green', 'green'));
  assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
  // The sources that the build makes are left out, and nobody searches because of them.
  shop.counts(); disk.disk.write('app/target/made/Grey.java', component('Grey', 'grey'));
  assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
  assert.deepEqual(shop.counts(), NOTHING);
  const find = disk.workspace.findFiles, exclude = names => { disk.workspace.findFiles = async (...asked) => (await find(...asked)).filter(uri => !names.includes(path.basename(uri.fsPath))); disk.fire('configuration', { affectsConfiguration: name => name === 'files.exclude' }); };
  exclude(['Red.java']); assert.deepEqual(await shop.list(till('')), ['blue', 'green']);
  exclude([]); assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
});

test('a source that comes while the project is searched is in the next list', async t => {
  const shop = started(t), { workspace, disk } = shop.disk, find = workspace.findFiles;
  workspace.findFiles = async (...asked) => { const found = await find(...asked); workspace.findFiles = find; disk.write(`${SOURCES}Green.java`, component('Green', 'green')); return found; };
  await shop.list(till(''));
  assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'red']);
});

test('of class files outside of the workspace and of those that files.watcherExclude leaves out nobody tells: the compiler is asked once another one is there', async t => {
  for (const isOutside of [true, false]) {
    const shop = started(t, isOutside ? {} : { watcherExclude: { '**/target/**': true, '**/node_modules/*/**': true } }), classes = isOutside ? path.join(path.dirname(shop.jar), 'classes') : shop.disk.at('app/target/classes'), late = (file, by) => { const time = new Date(Date.now() + by); fs.utimesSync(file, time, time); };
    shop.put(path.join(classes, 'lib', 'Base.class'), 'one'); shop.put(path.join(classes, 'lib', 'notes.txt'), 'one'); if (isOutside) shop.project.jars.push(classes);
    const asked = async name => { shop.counts(); assert.deepEqual(await shop.list(till(name)), name ? ['red'] : ['blue', 'red']); const { searches, runs: count } = shop.counts(); return [searches, count]; };
    await asked(''); assert.deepEqual([await asked('r'), await asked('')], [[0, 0], [0, 0]], 'the same classes');
    shop.put(path.join(classes, 'lib', 'Base.class'), 'two'); late(path.join(classes, 'lib', 'Base.class'), 2000); assert.deepEqual([await asked('r'), await asked('')], [[0, 1], [0, 0]], 'another one of the same size');
    shop.put(path.join(classes, 'lib', 'inner', 'More.class'), 'one'); assert.deepEqual([await asked('r'), await asked('')], [[0, 1], [0, 0]], 'a new one');
    fs.rmSync(path.join(classes, 'lib', 'inner'), { recursive: true }); assert.deepEqual([await asked('r'), await asked('')], [[0, 1], [0, 0]], 'one that is gone');
    shop.put(path.join(classes, 'lib', 'notes.txt'), 'other notes'); assert.deepEqual(await asked('r'), [0, 0]);
  }
});

test('sources that files.watcherExclude leaves out are read at each key, and what the search leaves out anyway changes nothing', async t => {
  const usual = started(t, { watcherExclude: { '**/node_modules/*/**': true, '**/build/**': true } }); await usual.list(till('')); usual.counts(); await usual.list(till('r')); assert.deepEqual(usual.counts(), NOTHING);
  const shop = started(t, { watcherExclude: { '**/java/shop/**': true } }); assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  fs.writeFileSync(shop.disk.at(`${SOURCES}Red.java`), component('Red', 'ruby')); assert.deepEqual(await shop.list(till('')), ['blue', 'ruby']);
  shop.put(shop.disk.at(`${SOURCES}Green.java`), component('Green', 'green')); assert.deepEqual(await shop.list(till('')), ['blue', 'green', 'ruby']);
});

test('nothing is kept where nobody would tell of a change', async t => {
  const shop = started(t, { isWatched: false });
  assert.deepEqual(await shop.list(till('')), ['blue', 'red']);
  fs.writeFileSync(shop.disk.at(`${SOURCES}Red.java`), component('Red', 'ruby'));
  assert.deepEqual(await shop.list(till('')), ['blue', 'ruby']);
});
