'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
// The real parser, with a count of the files it was given.
const java = require('../src/spring/java'), parsed = [], { parseJavaTokens } = java;
java.parseJavaTokens = (file, ...rest) => { parsed.push(file.uri); return parseJavaTokens(file, ...rest); };
const { registerJPAFeatures } = require('../src/jpa/vscode');
const { analyzeJPA, continueJPA, mayHoldQuery } = require('../src/jpa/model');

const ROOT = 'file:///p', live = { isCancellationRequested: false }, tick = () => new Promise(resolve => setImmediate(resolve));
const uriOf = value => ({ scheme: value.slice(0, value.indexOf(':')), path: value.replace(/^\w+:\/\//, ''), fsPath: value.replace(/^\w+:\/\//, ''), toString: () => value });
const at = (text, offset) => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };

/** A workspace in memory that counts what is asked of its disk. `files` holds what is on disk, by path. */
function workspaceOf(files, settings = {}) {
  const disk = new Map(Object.entries(files)), counts = { search: [], stat: [], read: [] }, settingsNow = { ...settings }, open = [], providers = {}, problems = new Map();
  class EventEmitter { constructor() { this.all = new Set(); this.event = listener => { this.all.add(listener); return { dispose: () => this.all.delete(listener) }; }; } fire(value) { for (const listener of [...this.all]) listener(value); } dispose() { this.all.clear(); } }
  const on = Object.fromEntries(['change', 'open', 'save', 'close', 'made', 'removed', 'renamed', 'folders', 'settings', 'appeared', 'altered', 'vanished'].map(name => [name, new EventEmitter()]));
  const dispose = () => ({ dispose() {} }), key = uri => uri.toString().slice(ROOT.length + 1), uri = name => uriOf(ROOT + '/' + name);
  const state = { wait: undefined, fail: undefined };
  const isFolder = name => [...disk.keys()].some(file => file.startsWith(name + '/'));
  // A file that was written with another text has another time.
  const times = new Map(), timeOf = name => { const last = times.get(name), text = disk.get(name); if (last?.text !== text) times.set(name, { text, time: (last?.time ?? 0) + 1 }); return times.get(name).time; };
  const provider = name => (_selector, value) => { providers[name] = value; return dispose(); };
  const vscode = {
    EventEmitter, FileType: { File: 1, Directory: 2, SymbolicLink: 64 }, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, CompletionItemKind: { Class: 6, Field: 4 },
    Range: class { constructor(sl, sc, el, ec) { this.start = { line: sl, character: sc }; this.end = { line: el, character: ec }; } }, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } },
    MarkdownString: class { value = ''; appendText(text) { this.value += text; return this; } }, Hover: class { constructor(content) { this.contents = [content]; } },
    CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, Location: class { constructor(target, range) { Object.assign(this, { uri: target, range }); } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    Uri: { parse: uriOf, file: value => uriOf('file://' + value.replace(/^[A-Z]:/i, '').replaceAll('\\', '/')) },
    window: { createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }) }, commands: { registerCommand: dispose },
    languages: {
      createDiagnosticCollection(name) { const told = []; problems.set(name, told); return { clear: () => told.push('clear'), set: target => told.push(key(target)), delete: target => told.push('without ' + key(target)), dispose() {} }; },
      registerCompletionItemProvider: provider('completion'), registerDefinitionProvider: provider('definition'), registerHoverProvider: provider('hover')
    },
    workspace: {
      isTrusted: true, textDocuments: open, workspaceFolders: [{ uri: uriOf(ROOT) }], getWorkspaceFolder: target => target.toString().startsWith(ROOT) ? { uri: uriOf(ROOT) } : undefined,
      async findFiles(pattern, exclude) {
        counts.search.push(pattern); if (state.fail) throw new Error(state.fail); const found = [...disk.keys()]; if (state.wait) await state.wait;
        const left = /\{(.*)\}/.exec(exclude)[1].split(',');
        return found.filter(name => (pattern.endsWith('.java') ? name.endsWith('.java') : name.endsWith('META-INF/orm.xml')) && !name.split('/').some(part => left.includes(part))).map(uri);
      },
      fs: {
        async stat(target) { const name = key(target); counts.stat.push(name); if (disk.has(name)) return { type: 1, size: Buffer.byteLength(disk.get(name)), mtime: timeOf(name), ctime: 0 }; if (isFolder(name)) return { type: 2, size: 0 }; throw new Error('no such file'); },
        async readFile(target) { const name = key(target); counts.read.push(name); const text = disk.get(name); if (state.reading?.name === name) await state.reading.gone; if (text === undefined) throw new Error('no such file'); return Buffer.from(text); }
      },
      getConfiguration: () => ({ get: (name, fallback) => settingsNow[name] ?? fallback }),
      createFileSystemWatcher: () => ({ onDidCreate: on.appeared.event, onDidChange: on.altered.event, onDidDelete: on.vanished.event, dispose() {} }),
      onDidChangeTextDocument: on.change.event, onDidOpenTextDocument: on.open.event, onDidSaveTextDocument: on.save.event, onDidCloseTextDocument: on.close.event,
      onDidCreateFiles: on.made.event, onDidDeleteFiles: on.removed.event, onDidRenameFiles: on.renamed.event, onDidChangeWorkspaceFolders: on.folders.event, onDidChangeConfiguration: on.settings.event
    }
  };
  function show(name, text = disk.get(name)) {
    const document = { uri: uri(name), languageId: name.endsWith('.java') ? 'java' : 'xml', text, getText: () => document.text, lineAt: line => ({ text: document.text.split('\n')[line] }), offsetAt: position => document.text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character };
    open.push(document); on.open.fire(document); return document;
  }
  return {
    vscode, disk, counts, state, on, uri, show, problems, settings: settingsNow,
    edit(document, text) { document.text = text; on.change.fire({ document, contentChanges: [{ text }] }); },
    close(document) { open.splice(open.indexOf(document), 1); on.close.fire(document); },
    complete: (document, offset) => providers.completion.provideCompletionItems(document, at(document.text, offset), live),
    hover: (document, offset) => providers.hover.provideHover(document, at(document.text, offset), live), define: (document, offset) => providers.definition.provideDefinition(document, at(document.text, offset), live),
    asked: () => ({ search: counts.search.length, stat: counts.stat.length, read: counts.read.length })
  };
}
const files = () => ({
  'src/demo/Person.java': 'package demo;\nimport jakarta.persistence.*;\n@Entity\npublic class Person {\n  @Id private Long id;\n  private String name;\n}\n',
  'src/demo/People.java': 'package demo;\nimport org.springframework.data.jpa.repository.*;\npublic interface People extends JpaRepository<Person, Long> {\n  Person findByName(String name);\n  @Query("select p from Person p where p.name = :name") Person named(String name);\n}\n',
  'src/demo/Texts.java': 'package demo;\npublic class Texts {\n  public static final String ALL = "select p from Person p";\n  int size() { return ALL.length(); }\n}\n',
  'src/demo/Service.java': 'package demo;\npublic class Service {\n  int count(int size) {\n    int total = 0;\n    return total + size;\n  }\n}\n',
  'src/demo/Plain.java': 'package demo;\npublic class Plain {\n  String word = "plain";\n}\n',
  'pom.xml': '<project/>'
});
const names = items => items.map(item => item.label);
/** What a model says, without the marks of the moment it was made. */
const said = ({ revision, indexedAt, ...model }) => model;
async function start(t, given = files(), settings) {
  const place = workspaceOf(given, settings), api = registerJPAFeatures({ subscriptions: [] }, place.vscode, { catalog: async () => ({ database: 'd', tables: [], views: [] }) });
  t.after(() => api.dispose()); await api.snapshot();
  /** The model must be the one that somebody who starts now gets. */
  const same = async () => {
    const mine = await api.snapshot(), other = workspaceOf(Object.fromEntries(place.disk), place.settings);
    other.vscode.workspace.textDocuments.push(...place.vscode.workspace.textDocuments);
    const fresh = registerJPAFeatures({ subscriptions: [] }, other.vscode);
    try { assert.deepEqual(said(mine), said(await fresh.snapshot())); } finally { fresh.dispose(); }
    return mine;
  };
  return { ...place, api, same };
}

test('typing in a Java file searches no folder, reads no file and parses no other file', async t => {
  const state = await start(t), service = state.show('src/demo/Service.java'), before = state.asked(); parsed.length = 0;
  assert.equal(before.search, 2);
  let typed = '';
  for (const key of '..surround with') {
    typed += key; const text = state.disk.get('src/demo/Service.java').replace('return total', typed + '\n    return total');
    state.edit(service, text);
    assert.deepEqual(await state.complete(service, text.indexOf(typed) + typed.length), []);
    await state.api.snapshot();
  }
  assert.deepEqual(state.asked(), before);
  assert.deepEqual([...new Set(parsed)], [ROOT + '/src/demo/Service.java']);
  assert.ok((await state.same()).files.some(file => file.text.includes('..surround with')));
});

test('an edit that makes the model anew parses the edited file and no other', async t => {
  const state = await start(t), person = state.show('src/demo/Person.java'), before = state.asked(); parsed.length = 0;
  for (const name of ['town', 'towns', 'street']) {
    state.edit(person, state.disk.get('src/demo/Person.java').replace('String name;', 'String name;\n  private String ' + name + ';'));
    assert.ok((await state.api.snapshot()).entities[0].attributes.some(item => item.name === name));
  }
  assert.deepEqual(parsed, Array(3).fill(ROOT + '/src/demo/Person.java')); assert.deepEqual(state.asked(), before);
});

test('a completion request outside of a string never waits for the model', async t => {
  const state = workspaceOf(files()); state.state.wait = new Promise(() => {});
  const api = registerJPAFeatures({ subscriptions: [] }, state.vscode); t.after(() => api.dispose());
  const people = state.show('src/demo/People.java'), pom = state.show('pom.xml');
  const waits = async request => { let done; void request.then(value => { done = value ?? null; }); for (let i = 0; i < 5; i++) await tick(); return done; };
  assert.deepEqual(await waits(state.complete(people, people.text.indexOf('findByName') + 4)), []);
  assert.deepEqual(await waits(state.complete(people, people.text.indexOf('"select'))), []);
  assert.deepEqual(await waits(state.complete(pom, 3)), []);
  assert.deepEqual(await waits(state.define(pom, 3)), []);
  assert.equal(await waits(state.hover(pom, 3)), null);
  assert.equal(await waits(state.complete(people, people.text.indexOf('p.name') + 2)), undefined, 'Inside of a query the entities have to be known.');
  assert.deepEqual(state.counts.search, ['**/*.java']);
});

test('a query is completed with the unsaved text of another open file', async t => {
  const state = await start(t), person = state.show('src/demo/Person.java'), people = state.show('src/demo/People.java'), before = state.asked();
  const caret = people.text.indexOf('p.name') + 2;
  assert.deepEqual(names(await state.complete(people, caret)), ['id', 'name']);
  state.edit(person, person.text.replace('String name;', 'String name;\n  private String town;'));
  assert.deepEqual(names(await state.complete(people, caret)), ['id', 'name', 'town']);
  assert.deepEqual(state.asked(), before);
  await state.same();
  state.close(person);
  assert.deepEqual(names(await state.complete(people, caret)), ['id', 'name'], 'The edits were thrown away.');
  assert.deepEqual(state.asked().search, before.search);
  await state.same();
});

test('a saved file is read again only once it is closed', async t => {
  const state = await start(t), person = state.show('src/demo/Person.java'), before = state.asked();
  const text = person.text.replace('name;', 'label;'); state.edit(person, text);
  state.disk.set('src/demo/Person.java', text); state.on.change.fire({ document: person, contentChanges: [] }); state.on.save.fire(person); state.on.altered.fire(state.uri('src/demo/Person.java'));
  assert.ok((await state.api.snapshot()).entities[0].attributes.some(item => item.name === 'label'));
  assert.deepEqual(state.asked(), before);
  state.close(person);
  assert.ok((await state.same()).entities[0].attributes.some(item => item.name === 'label'));
  assert.deepEqual(state.counts.read.slice(before.read), ['src/demo/Person.java']);
});

test('a file that another program writes is read again, and no other', async t => {
  const state = await start(t), before = state.asked();
  state.disk.set('src/demo/Person.java', state.disk.get('src/demo/Person.java').replace('name;', 'label;')); state.on.altered.fire(state.uri('src/demo/Person.java'));
  const model = await state.same();
  assert.ok(model.entities[0].attributes.some(item => item.name === 'label'));
  assert.equal(state.asked().search, before.search); assert.deepEqual(state.counts.read.slice(before.read), ['src/demo/Person.java']);
  state.on.altered.fire(state.uri('README.md')); state.on.altered.fire(state.uri('target/demo/Person.java')); await state.api.snapshot();
  assert.equal(state.asked().read, before.read + 1);
});

const order = 'package demo;\nimport jakarta.persistence.*;\n@Entity public class Order { @Id Long id; }\n';
for (const [where, made, removed, renamed] of [
  ['by another program', (state, uri) => state.on.appeared.fire(uri), (state, uri) => state.on.vanished.fire(uri), (state, oldUri, newUri) => { state.on.vanished.fire(oldUri); state.on.appeared.fire(newUri); }],
  ['in the application', (state, uri) => state.on.made.fire({ files: [uri] }), (state, uri) => state.on.removed.fire({ files: [uri] }), (state, oldUri, newUri) => state.on.renamed.fire({ files: [{ oldUri, newUri }] })]
]) test('a file and a folder that is created, renamed or deleted ' + where + ' counts at the next request', async t => {
  const state = await start(t), entities = async () => (await state.same()).entities.map(entity => entity.fqn + ' ' + entity.uri.slice(ROOT.length + 1)).sort();
  const people = state.show('src/demo/People.java'), from = people.text.replace('select p from Person p', 'select p from '), caret = from.indexOf('select p from ') + 14;
  state.edit(people, from); assert.deepEqual(names(await state.complete(people, caret)), ['Person']);
  let searches = state.asked().search;
  state.disk.set('src/demo/Order.java', order); made(state, state.uri('src/demo/Order.java'));
  assert.deepEqual(names(await state.complete(people, caret)).sort(), ['Order', 'Person']); assert.equal(state.asked().search, searches + 2);
  assert.deepEqual(await entities(), ['demo.Order src/demo/Order.java', 'demo.Person src/demo/Person.java']);
  state.disk.delete('src/demo/Order.java'); state.disk.set('src/shop/Order.java', order.replace('demo', 'shop')); renamed(state, state.uri('src/demo/Order.java'), state.uri('src/shop/Order.java'));
  assert.deepEqual(await entities(), ['demo.Person src/demo/Person.java', 'shop.Order src/shop/Order.java']);
  // One event tells of a folder with everything in it.
  state.disk.delete('src/shop/Order.java'); state.disk.set('src/store/Order.java', order.replace('demo', 'store')); renamed(state, state.uri('src/shop'), state.uri('src/store'));
  assert.deepEqual(await entities(), ['demo.Person src/demo/Person.java', 'store.Order src/store/Order.java']);
  state.disk.delete('src/store/Order.java'); removed(state, state.uri('src/store'));
  assert.deepEqual(await entities(), ['demo.Person src/demo/Person.java']);
  // Neither build results nor files of another kind are any of its business.
  searches = state.asked().search;
  for (const name of ['target/demo/Order.java', 'notes.txt']) { state.disk.set(name, order); made(state, state.uri(name)); await state.api.snapshot(); state.disk.delete(name); removed(state, state.uri(name)); }
  assert.deepEqual(await entities(), ['demo.Person src/demo/Person.java']); assert.equal(state.asked().search, searches);
  // Among very many new ones the folder is not looked for one by one.
  const stats = state.asked().stat; state.disk.set('src/late/Order.java', order.replace('demo', 'late'));
  for (let i = 0; i < 200; i++) made(state, state.uri('dist/' + i + '.txt')); made(state, state.uri('src/late'));
  assert.deepEqual(await entities(), ['demo.Person src/demo/Person.java', 'late.Order src/late/Order.java']); assert.ok(state.asked().stat - stats < 40); assert.equal(state.asked().search, searches + 2);
});

test('a folder that comes with its files is searched, and one without them changes nothing', async t => {
  for (const come of [(state, uri) => state.on.appeared.fire(uri), (state, uri) => state.on.made.fire({ files: [uri] })]) {
    const state = await start(t), before = state.asked().search;
    state.disk.set('src/late/Order.java', order.replace('demo', 'late')); come(state, state.uri('src/late'));
    assert.deepEqual((await state.same()).entities.map(entity => entity.fqn).sort(), ['demo.Person', 'late.Order']); assert.equal(state.asked().search, before + 2);
    come(state, state.uri('src/empty')); await state.api.snapshot(); assert.equal(state.asked().search, before + 2);
  }
});

test('a folder that is exchanged for another within one moment is read again', async t => {
  const state = await start(t);
  state.disk.set('src/demo/Person.java', state.disk.get('src/demo/Person.java').replace('name;', 'label;')); state.on.altered.fire(state.uri('src/demo'));
  assert.ok((await state.same()).entities[0].attributes.some(item => item.name === 'label'));
});

test('a new file counts from its opening, also when nobody told of it yet', async t => {
  const state = await start(t); state.disk.set('src/demo/Order.java', order); state.show('src/demo/Order.java');
  assert.equal((await state.same()).entities.length, 2);
  // A document that comes back with unsaved edits is not what the disk says.
  state.show('src/demo/Plain.java', order.replace('Order', 'Draft'));
  assert.deepEqual((await state.same()).entities.map(entity => entity.name).sort(), ['Draft', 'Order', 'Person']);
});

test('a change during the reading is not lost', async t => {
  const state = workspaceOf(files()), api = registerJPAFeatures({ subscriptions: [] }, state.vscode); t.after(() => api.dispose());
  let goOn; state.state.reading = { name: 'src/demo/Person.java', gone: new Promise(resolve => { goOn = resolve; }) };
  while (!state.counts.read.includes('src/demo/Person.java')) await tick();
  state.disk.set('src/demo/Person.java', state.disk.get('src/demo/Person.java').replace('name;', 'label;')); state.on.altered.fire(state.uri('src/demo/Person.java'));
  state.disk.set('src/demo/Order.java', order); state.on.appeared.fire(state.uri('src/demo/Order.java'));
  state.state.reading = undefined; goOn();
  const model = await api.snapshot();
  assert.equal(model.entities.length, 2); assert.ok(model.entities.find(item => item.name === 'Person').attributes.some(item => item.name === 'label'));
});

test('a folder that goes while the search is under way leaves no file behind', async t => {
  const state = workspaceOf({ ...files(), 'src/shop/Order.java': order.replace('demo', 'shop') }); let goOn; state.state.wait = new Promise(resolve => { goOn = resolve; });
  const api = registerJPAFeatures({ subscriptions: [] }, state.vscode); t.after(() => api.dispose());
  while (!state.counts.search.length) await tick();
  state.disk.delete('src/shop/Order.java'); state.on.vanished.fire(state.uri('src/shop')); state.state.wait = undefined; goOn();
  const model = await api.snapshot();
  assert.deepEqual(model.entities.map(entity => entity.name), ['Person']); assert.deepEqual(model.issues, []);
});

test('a failed search is made again at the next request', async t => {
  const state = workspaceOf(files()); state.state.fail = 'busy';
  const api = registerJPAFeatures({ subscriptions: [] }, state.vscode); t.after(() => api.dispose());
  await assert.rejects(api.snapshot(), /busy/); state.state.fail = undefined;
  assert.equal((await api.snapshot()).entities.length, 1);
  state.disk.set('src/demo/Order.java', order); state.on.appeared.fire(state.uri('src/demo/Order.java')); state.state.fail = 'busy';
  await assert.rejects(api.snapshot(), /busy/); state.state.fail = undefined;
  assert.equal((await api.snapshot()).entities.length, 2);
});

test('mapping files follow their setting, their disk and their open document', async t => {
  const mapping = table => `<entity-mappings xmlns="https://jakarta.ee/xml/ns/persistence/orm" version="3.2"><named-query name="all"><query>select p from Person p where p.name = 1</query></named-query><entity class="demo.Person"><table name="${table}"/></entity></entity-mappings>`;
  const state = await start(t, { ...files(), 'src/META-INF/orm.xml': mapping('found'), 'target/own.xml': mapping('named') }), table = async () => (await state.same()).entities[0].table.name;
  assert.equal(await table(), 'found');
  const document = state.show('src/META-INF/orm.xml'), before = state.asked();
  assert.deepEqual(names(await state.complete(document, document.text.indexOf('p.name') + 2)), ['id', 'name']);
  state.edit(document, mapping('typed')); assert.equal(await table(), 'typed');
  const pom = state.show('pom.xml'); state.edit(pom, '<project>\n</project>'); assert.equal(await table(), 'typed');
  assert.deepEqual(state.asked(), before);
  state.settings.mappingFiles = ['target/own.xml']; state.on.settings.fire({ affectsConfiguration: name => name === 'rocketbrain.jpa' });
  assert.equal(await table(), 'named');
  state.disk.set('target/own.xml', mapping('written')); state.on.altered.fire(state.uri('target/own.xml'));
  assert.equal(await table(), 'written');
  state.settings.mappingFiles = []; state.on.settings.fire({ affectsConfiguration: name => name === 'rocketbrain.jpa' });
  assert.equal(await table(), 'typed');
});

test('what another file said about a type is gone with that file', async t => {
  const state = await start(t, { ...files(), 'src/demo/Person.java': files()['src/demo/Person.java'].replace('persistence.*;', 'persistence.*;\nimport java.util.*;').replace('  private String name;', '  @Column(name = "own") private String name;\n  @ManyToOne private Town town;') });
  const person = async () => { const { attributes } = (await state.same()).entities.find(entity => entity.name === 'Person'), [name, town] = ['name', 'town'].map(wanted => attributes.find(item => item.name === wanted)); return [name.columns[0].name, town.targetFqn]; };
  assert.deepEqual(await person(), ['own', 'java.util.Town']);
  const come = (name, text) => { state.disk.set(name, text); state.on.appeared.fire(state.uri(name)); }, go = name => { state.disk.delete(name); state.on.vanished.fire(state.uri(name)); };
  come('src/demo/Town.java', order.replace('Order', 'Town')); assert.deepEqual(await person(), ['own', 'demo.Town'], 'A type of the same package comes before an import of everything.');
  go('src/demo/Town.java'); assert.deepEqual(await person(), ['own', 'java.util.Town']);
  come('src/META-INF/orm.xml', '<entity-mappings xmlns="https://jakarta.ee/xml/ns/persistence/orm" version="3.2"><entity class="demo.Person"><attributes><basic name="name"><column name="mapped"/></basic></attributes></entity></entity-mappings>');
  assert.deepEqual(await person(), ['mapped', 'java.util.Town']); go('src/META-INF/orm.xml'); assert.deepEqual(await person(), ['own', 'java.util.Town']);
});

test('the model stands in the same order whatever order the files are found in', async t => {
  const given = { ...files(), 'src/demo/Order.java': order, 'src/demo/Coin.java': order.replace('Order', 'Coin') }, first = await (await start(t, given)).same();
  assert.deepEqual(first.entities.map(entity => entity.name), ['Coin', 'Order', 'Person']);
  const other = await (await start(t, Object.fromEntries(Object.entries(given).reverse()))).same();
  assert.deepEqual(said(other), said(first));
});

test('a changed exclusion and the refresh command search again', async t => {
  const state = await start(t), before = state.asked();
  state.on.settings.fire({ affectsConfiguration: name => name === 'editor.fontSize' }); await state.api.snapshot(); assert.deepEqual(state.asked(), before);
  state.on.settings.fire({ affectsConfiguration: name => name === 'files.exclude' }); await state.api.snapshot(); assert.equal(state.asked().search, before.search + 2);
  state.on.folders.fire({}); await state.api.snapshot(); assert.equal(state.asked().search, before.search + 4);
  state.disk.set('src/demo/Order.java', order); assert.equal((await state.api.refresh()).entities.length, 2);
});

/** The clock of the seconds that pass between two questions. */
function clockOf(t) { const clock = { now: Date.now() }; t.mock.method(Date, 'now', () => clock.now); return () => { clock.now += 10_000; }; }

test('what files.watcherExclude leaves out is looked at again after some seconds, and only that', async t => {
  const pass = clockOf(t), state = await start(t, { ...files(), 'generated/demo/Order.java': order }, { watcherExclude: { '**/generated/**': true, '**/target/**': true } }); let told = 0; state.api.onDidChange(() => told++);
  const names = async () => (await state.api.snapshot()).entities.map(entity => entity.name).sort(), since = (last => () => { const now = state.asked(), more = [now.search - last.search, now.stat - last.stat, now.read - last.read]; last = now; return more; })(state.asked()), { revision } = await state.api.snapshot();
  // A generator writes another text of the same length and one more file. Nobody tells of it.
  state.disk.set('generated/demo/Order.java', order.replaceAll('Order', 'Bills')); state.disk.set('generated/demo/Extra.java', order.replaceAll('Order', 'Extra'));
  assert.deepEqual(await names(), ['Order', 'Person']); assert.deepEqual([since(), told], [[0, 0, 0], 0]);
  pass(); assert.deepEqual(await names(), ['Bills', 'Extra', 'Person']); assert.deepEqual([since(), told], [[2, 2, 2], 1]); const model = await state.same(); assert.notEqual(model.revision, revision);
  // The same files in another order make the same model, and a comparison with the database stays.
  await state.api.compareCatalog(); told = 0; const first = state.disk.get('generated/demo/Order.java'); state.disk.delete('generated/demo/Order.java'); state.disk.set('generated/demo/Order.java', first); pass(); since();
  assert.equal(await state.api.snapshot(), model); assert.deepEqual([since(), told], [[2, 2, 0], 0]); assert.ok(state.api.catalogComparison()); assert.equal(await state.api.snapshot(), model); assert.deepEqual(since(), [0, 0, 0]);
  state.disk.delete('generated/demo/Extra.java'); pass(); assert.deepEqual(await names(), ['Bills', 'Person']);
});

test('where nothing is watched every file is compared, and where all is told nobody looks', async t => {
  const pass = clockOf(t), share = await start(t, files(), { watcherExclude: { '**': true } }), usual = await start(t, files(), { watcherExclude: { '**/.git/objects/**': true, '**/node_modules/*/**': true, '**/target/**': true } });
  for (const state of [share, usual]) state.disk.set('src/demo/Person.java', files()['src/demo/Person.java'].replaceAll('Person', 'Friend'));
  const before = [share, usual].map(state => state.asked()); pass(); assert.deepEqual([(await share.api.snapshot()).entities[0].name, (await usual.api.snapshot()).entities[0].name], ['Friend', 'Person']);
  assert.deepEqual([share, usual].map((state, index) => [state.asked().search - before[index].search, state.asked().stat - before[index].stat, state.asked().read - before[index].read]), [[2, 5, 1], [0, 0, 0]]);
});

test('a look that takes longer than those seconds counts for everybody who waited for it', async t => {
  const pass = clockOf(t), share = await start(t, files(), { watcherExclude: { '**': true } }); let free; share.state.wait = new Promise(resolve => { free = resolve; });
  pass(); const { search } = share.asked(), asked = [1, 2, 3].map(() => share.api.snapshot()); await tick(); pass(); free(); await Promise.all(asked); assert.equal(share.asked().search - search, 2);
  pass(); await share.api.snapshot(); assert.equal(share.asked().search - search, 4);
});

test('listeners are told once the typing rests, and a comparison is gone with the first key', async t => {
  const state = await start(t); let told = 0; state.api.onDidChange(() => told++);
  assert.equal((await state.api.compareCatalog()).database, 'd'); told = 0;
  const service = state.show('src/demo/Service.java');
  for (let i = 0; i < 20; i++) { state.edit(service, service.text.replace('total;', 'total ;')); assert.equal(state.api.catalogComparison(), undefined); await tick(); }
  assert.equal(told, 0);
  await new Promise(resolve => setTimeout(resolve, 320)); assert.equal(told, 1);
  state.on.change.fire({ document: service, contentChanges: [] }); await new Promise(resolve => setTimeout(resolve, 320)); assert.equal(told, 1, 'A save changes no text.');
});

test('only the files whose problems changed are told to the editor', async t => {
  const keyless = name => `package demo;\nimport jakarta.persistence.*;\n@Entity public class ${name} { String title; }\n`;
  const state = await start(t, { 'src/demo/A.java': keyless('A'), 'src/demo/B.java': keyless('B'), 'src/demo/Service.java': files()['src/demo/Service.java'] }), told = state.problems.get('rocketbrain-jpa');
  assert.deepEqual(told.splice(0).sort(), ['src/demo/A.java', 'src/demo/B.java']);
  const a = state.show('src/demo/A.java'), service = state.show('src/demo/Service.java');
  state.edit(service, service.text.replace('int total', 'int  total')); await state.api.snapshot(); assert.deepEqual(told, []);
  state.edit(a, '\n' + a.text); await state.api.snapshot(); assert.deepEqual(told.splice(0), ['src/demo/A.java']);
  state.edit(a, a.text.replace('String title', '@Id Long id')); await state.api.snapshot(); assert.deepEqual(told.splice(0), ['without src/demo/A.java']);
  state.settings['diagnostics.enabled'] = false; state.on.settings.fire({ affectsConfiguration: name => name === 'rocketbrain.jpa' }); await state.api.snapshot(); assert.deepEqual(told.splice(0), ['without src/demo/B.java']);
});

test('the problems of an edited file are told again also where they are the same: the editor moved its marks with the text', async t => {
  const shop = 'package demo;\nimport jakarta.persistence.*;\nimport java.util.List;\n@Entity public class Shop {\n  @Id Long id;\n  @OneToMany(mappedBy = "keeper") List<Pet> pets;\n}\n';
  const state = await start(t, { 'src/demo/Shop.java': shop, 'src/demo/Pet.java': order.replace('Order', 'Pet'), 'src/demo/Keyless.java': 'package demo;\nimport jakarta.persistence.*;\n@Entity public class Keyless { String title; }\n' });
  const told = state.problems.get('rocketbrain-jpa'), document = state.show('src/demo/Shop.java'), problem = async () => (await state.api.snapshot()).diagnostics.find(item => item.uri.endsWith('Shop.java')), first = await problem();
  told.length = 0;
  for (const name of ['c', 'ca', 'cat', 'cats']) state.edit(document, shop.replace('pets', name));
  assert.deepEqual(await problem(), first, 'the same words at the same place'); assert.deepEqual(told.splice(0), ['src/demo/Shop.java']);
  // A line that is cut and pasted before the model is made again: the file is the one the model has, but the mark went with the cut line.
  const { text } = document, model = await state.api.snapshot(), cut = () => { state.edit(document, text.replace(/ {2}@OneToMany.*\n/u, '')); state.edit(document, text); };
  cut(); assert.equal((await state.api.snapshot()).entities, model.entities, 'the model stays'); assert.deepEqual(told.splice(0), ['src/demo/Shop.java']);
  cut(); for (let turn = 0; !told.length && turn < 100; turn++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(told.splice(0), ['src/demo/Shop.java'], 'also when nobody asks for the model');
  state.on.change.fire({ document, contentChanges: [] }); await state.api.refresh(); assert.deepEqual(told, [], 'without an edit no mark moved');
});

test('the model is carried over an edit only where it comes out the same', () => {
  const all = Object.entries({ ...files(),
    'src/demo/Half.java': 'package demo;\nimport org.hibernate.boot.model.FunctionContributor;\npublic class Half implements FunctionContributor {\n  public void contributeFunctions(FunctionContributions c) { c.getFunctionRegistry(); }\n}\n',
    'src/demo/Store.java': 'package demo;\nimport jakarta.persistence.EntityManager;\npublic class Store {\n  EntityManager em;\n  Object all() { return null; }\n}\n' }).filter(([name]) => name.endsWith('.java')).map(([name, text]) => ({ uri: ROOT + '/' + name, text }));
  const model = analyzeJPA(all);
  for (const [name, from, to, carried] of [
    ['Service', 'int total = 0;', 'int total = 10; // more\n', true], ['Texts', 'ALL.length()', 'ALL.length() + 1', true], ['Store', 'return null', 'return this', true],
    ['Service', 'int size', 'long size', false], ['Service', 'int count', 'int counts', false], ['Service', '{\n    int', '{ {\n    int', false], ['Texts', 'from Person p', 'from Person q', false], ['Person', 'name;', 'name ;', false],
    ['Store', 'return null', 'return em.createQuery("select p from Person p where p.name = :n")', false], ['Half', 'c.getFunctionRegistry()', 'c.getFunctionRegistry().namedDescriptorBuilder("half")', false], ['Plain', '"plain"', '"plainer"', false]
  ]) {
    const after = all.map(file => file.uri.endsWith('/' + name + '.java') ? { uri: file.uri, text: file.text.replace(from, () => to) } : file);
    assert.notDeepEqual(after, all, name); const next = continueJPA(model, all, after);
    assert.equal(Boolean(next), carried, name + ': ' + to); if (next) assert.deepEqual(next, analyzeJPA(after.map(file => ({ ...file }))));
  }
  assert.equal(continueJPA(model, all, all.slice(1)), undefined);
  const strategy = analyzeJPA(all, { namingStrategy: { physical: 'demo.Service' } }); assert.equal(continueJPA(strategy, all, all), undefined);
});

test('a constant that a query uses is followed into the file that declares it', async t => {
  const given = files(); given['src/demo/People.java'] = given['src/demo/People.java'].replace('"select p from Person p where p.name = :name"', 'Texts.ALL');
  const state = await start(t, given), texts = state.show('src/demo/Texts.java'), ranges = async () => (await state.same()).queries.filter(query => query.text?.startsWith('select')).map(query => query._map[0]);
  const [from] = await ranges(); state.edit(texts, texts.text.replace('  int size() { return', '  int size() { int n = 1; return')); assert.deepEqual(await ranges(), [from]);
  state.edit(texts, texts.text.replace('  public static', '    public static')); assert.deepEqual(await ranges(), [from + 2]);
  assert.deepEqual(names(await state.complete(texts, texts.text.indexOf('from Person') + 8)), ['Person']);
});

test('a query can only stand between the quotes of a string or text block', () => {
  const file = { uri: ROOT + '/A.java', text: 'class A { /* "a" */ char c = \'x\'; String s = "one"; String t = """\n  two\n  """; int n = 1; }' }, holds = word => mayHoldQuery(file, at(file.text, file.text.indexOf(word) + 1));
  assert.deepEqual(['one', 'two', 'a"', 'x\'', 'class', '= 1', '"one', '"""'].map(holds), [true, true, false, false, false, false, true, true]);
  assert.equal(mayHoldQuery(file, at(file.text, file.text.indexOf('"one"'))), false); assert.equal(mayHoldQuery(file, at(file.text, file.text.indexOf('"one"') + 5)), false);
});
