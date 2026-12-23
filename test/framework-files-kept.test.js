'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { countedDisk } = require('./helpers/counted-disk');
const { Position } = require('./helpers/fake-document');

// Completion and navigation in the settings of Micronaut and Quarkus applications, through what the extension registers and over real
// folders. Every file that is read and every folder that is listed is counted.

const read = [], listed = [], { readFileSync, opendirSync, readdirSync } = fs;
fs.readFileSync = (file, ...rest) => { read.push(String(file)); return readFileSync(file, ...rest); };
fs.opendirSync = (folder, ...rest) => { listed.push(String(folder)); return opendirSync(folder, ...rest); };
fs.readdirSync = (folder, ...rest) => { listed.push(String(folder)); return readdirSync(folder, ...rest); };

const { registerMicronautWorkbench } = require('../src/java/micronaut-vscode');
const { registerQuarkusWorkbench } = require('../src/java/quarkus-vscode');

class Range { constructor(line, character, endLine, endCharacter) { this.start = new Position(line, character); this.end = new Position(endLine, endCharacter); } }
const none = () => ({ dispose() {} }), JAVA = 'src/main/java/shop/', RESOURCES = 'src/main/resources/', SETTINGS = RESOURCES + 'application.properties';
const POM = `<project><modelVersion>4.0.0</modelVersion>
<parent><groupId>io.micronaut.platform</groupId><artifactId>micronaut-parent</artifactId><version>5.0.1</version></parent>
<groupId>shop</groupId><artifactId>till</artifactId><version>1.0</version></project>`;
const QUARKUS_POM = `<project><modelVersion>4.0.0</modelVersion><groupId>shop</groupId><artifactId>till</artifactId><version>1.0</version>
<build><plugins><plugin><groupId>io.quarkus.platform</groupId><artifactId>quarkus-maven-plugin</artifactId><version>3.20.1</version>
<executions><execution><goals><goal>build</goal></goals></execution></executions></plugin></plugins></build></project>`;
const PLAIN_POM = '<project><modelVersion>4.0.0</modelVersion><groupId>shop</groupId><artifactId>books</artifactId><version>1.0</version></project>';

const FRAMEWORKS = {
  Micronaut: { register: registerMicronautWorkbench, pom: POM,
    unit: (name, key) => `package shop;\nimport io.micronaut.context.annotation.Property;\nclass ${name} {\n  @Property(name = "${key}") String value;\n}\n` },
  Quarkus: { register: registerQuarkusWorkbench, pom: QUARKUS_POM,
    unit: (name, key) => `package shop;\nimport org.eclipse.microprofile.config.inject.ConfigProperty;\nclass ${name} {\n  @ConfigProperty(name = "${key}") String value;\n}\n` }
};

/** An open document over a file of the folder. */
function opened(disk, name, text = readFileSync(disk.at(name), 'utf8')) {
  const file = disk.at(name), document = { uri: disk.uri(file), fileName: file, version: 1, isDirty: false, isClosed: false, getText: () => text, get lineCount() { return text.split('\n').length; },
    lineAt: line => ({ text: text.split('\n')[line].replace(/\r$/u, '') }),
    offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character,
    edit(next) { text = next; document.version++; document.isDirty = true; },
    save() { fs.writeFileSync(file, text); document.isDirty = false; disk.fire('saved', document); } };
  disk.workspace.textDocuments.push(document);
  return document;
}

function editor(framework, disk, projects) {
  const providers = {}, listeners = new Set();
  const vscode = { Position, Range, Location: class { constructor(uri, range) { this.uri = uri; this.range = range; } }, CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: { Property: 9 },
    Uri: { parse: text => disk.uri(fileURLToPath(text)) }, ProgressLocation: { Notification: 15 }, ViewColumn: { One: 1 }, workspace: disk.workspace,
    window: { createOutputChannel: () => ({ append() {}, appendLine() {}, dispose() {} }), onDidChangeActiveTextEditor: none, createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }) },
    commands: { registerCommand: none, executeCommand: async () => undefined },
    debug: { onDidStartDebugSession: none, onDidTerminateDebugSession: none, onDidChangeActiveDebugSession: none, registerDebugConfigurationProvider: none, registerDebugAdapterTrackerFactory: none },
    languages: { registerCompletionItemProvider: (_selector, provider) => { providers.completion = provider; return none(); }, registerDefinitionProvider: (_selector, provider) => { providers.definition = provider; return none(); } } };
  const workbench = { getSnapshot: () => ({ projects: projects() }), onDidChange: run => { listeners.add(run); return { dispose: () => listeners.delete(run) }; } };
  const registered = FRAMEWORKS[framework].register(vscode, { workbench, getState: () => ({ state: 'running', ready: true }), debug: { processes: {} } });
  /** What the list offers at the end of this line. */
  const keys = (document, line = document.lineCount - 1) => providers.completion.provideCompletionItems(document, new Position(line, document.lineAt(line).text.length), { isCancellationRequested: false })?.map(item => item.label);
  const target = (document, line) => { const found = providers.definition.provideDefinition(document, new Position(line, 2), { isCancellationRequested: false }); return found && [found].flat().map(item => `${item.uri.toString().split('/').at(-1)}:${item.range.start.line}`); };
  return { keys, target, dispose: () => registered.dispose() };
}

/** An application beside a project of another kind, with its settings open. */
function started(t, framework, { isWatched = true, files = {} } = {}) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rb-framework-files-')), { unit, pom } = FRAMEWORKS[framework];
  const all = { 'till/pom.xml': pom, ['till/' + JAVA + 'Till.java']: unit('Till', 'shop.name'), ['till/' + JAVA + 'back/Store.java']: unit('Store', 'shop.store'), ['till/' + SETTINGS]: 'shop.', 'books/pom.xml': PLAIN_POM, ['books/' + JAVA + 'Book.java']: 'package shop; class Book {}', ...files };
  for (const [name, text] of Object.entries(all)) { const file = path.join(root, ...name.split('/')); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  const disk = countedDisk(root, { isWatched }), projects = ['books', 'till'].map(name => ({ name, root: path.join(root, name), uri: disk.uri(path.join(root, name)).toString(), tool: 'maven', sourceRoots: [] }));
  Object.assign(disk.workspace, { isTrusted: true, textDocuments: [], getWorkspaceFolder: () => disk.workspace.workspaceFolders[0], getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidSaveTextDocument: disk.on('saved') });
  const shown = editor(framework, disk, () => projects.map(project => ({ ...project }))), settings = opened(disk, 'till/' + SETTINGS);
  t.after(async () => { await shown.dispose(); fs.rmSync(root, { recursive: true, force: true }); });
  const names = list => list.splice(0).filter(file => file.startsWith(root)).map(file => path.relative(root, file).replaceAll('\\', '/'));
  const start = () => { read.length = 0; listed.length = 0; };
  return { root, disk, projects, settings, unit, ...shown, asked: () => ({ read: names(read), listed: names(listed) }), start,
    /** What an editor offers that has kept nothing. */
    anew() { const other = editor(framework, { ...disk, workspace: { ...disk.workspace, createFileSystemWatcher: undefined } }, () => projects), answer = other.keys(settings); other.dispose(); start(); return answer; } };
}

for (const framework of Object.keys(FRAMEWORKS)) {
  test(`${framework}: typing in the settings reads no file again and lists no folder, and never looks into another project`, t => {
    const shop = started(t, framework);
    shop.start();
    assert.deepEqual(shop.keys(shop.settings), ['shop.name', 'shop.store']);
    const first = shop.asked();
    assert.deepEqual(first.read.filter(name => name.startsWith('books')), [], 'the build file of another project');
    assert.equal(first.read.filter(name => name.endsWith('.java')).length, 2);
    for (let key = 1; key <= 20; key++) {
      shop.settings.edit(`# ${'x'.repeat(key)}\nshop.n`);
      assert.deepEqual(shop.keys(shop.settings), ['shop.name']);
      shop.settings.edit(`# ${'x'.repeat(key)}\nshop.store=1\nshop.`);
      assert.deepEqual(shop.keys(shop.settings), ['shop.name', 'shop.store']);
      assert.deepEqual(shop.target(shop.settings, 1), ['Store.java:3']);
    }
    assert.deepEqual(shop.asked(), { read: [], listed: [] });
  });

  test(`${framework}: a file that came, went, moved or changed is in the next list, whoever did it, and no other file is read again`, t => {
    const shop = started(t, framework), keys = () => shop.keys(shop.settings), once = (expected, readAgain) => {
      const shown = keys(), { read: files } = shop.asked();
      assert.deepEqual(shown, expected);
      assert.deepEqual(files.filter(name => name.endsWith('.java')), readAgain);
      assert.deepEqual(shop.anew(), expected, 'as if nothing was kept');
    };
    keys(); shop.start();
    for (const by of [shop.disk.disk, shop.disk.app]) {
      by.write('till/' + JAVA + 'New.java', shop.unit('New', 'shop.new'));
      once(['shop.name', 'shop.new', 'shop.store'], ['till/' + JAVA + 'New.java']);
      by.move('till/' + JAVA + 'New.java', 'till/' + JAVA + 'back/Later.java');
      once(['shop.name', 'shop.new', 'shop.store'], ['till/' + JAVA + 'back/Later.java']);
      by.remove('till/' + JAVA + 'back/Later.java');
      once(['shop.name', 'shop.store'], []);
    }
    shop.disk.disk.write('till/' + JAVA + 'Till.java', shop.unit('Till', 'shop.title'));
    once(['shop.store', 'shop.title'], ['till/' + JAVA + 'Till.java']);
  });

  test(`${framework}: of a folder only the folder is told, and its files are seen all the same`, t => {
    const shop = started(t, framework), keys = () => shop.keys(shop.settings);
    assert.deepEqual(keys(), ['shop.name', 'shop.store']);
    for (const by of [shop.disk.disk, shop.disk.app]) {
      by.move('till/' + JAVA + 'back', 'back-aside');
      assert.deepEqual(keys(), ['shop.name']);
      assert.deepEqual(shop.anew(), ['shop.name']);
      by.move('back-aside', 'till/' + JAVA + 'back');
      assert.deepEqual(keys(), ['shop.name', 'shop.store']);
      by.move('till/src/main/java', 'java-aside');
      assert.deepEqual(keys(), []);
      by.move('java-aside', 'till/src/main/java');
      assert.deepEqual(keys(), ['shop.name', 'shop.store']);
    }
  });

  test(`${framework}: what files.watcherExclude names is looked at again, and the rest is not read twice`, t => {
    const shop = started(t, framework), keys = () => shop.keys(shop.settings), back = 'till/' + JAVA + 'back/', put = (name, key) => fs.writeFileSync(shop.disk.at(back + name), shop.unit(name.slice(0, -5), key));
    shop.disk.workspace.getConfiguration = section => ({ get: (key, fallback) => section === 'files' && key === 'watcherExclude' ? { '**/back/**': true } : fallback }); shop.disk.fire('configuration', { affectsConfiguration: () => true });
    assert.deepEqual(keys(), ['shop.name', 'shop.store']); shop.start();
    put('Store.java', 'shop.stock'); put('New.java', 'shop.new'); assert.deepEqual(keys(), ['shop.name', 'shop.new', 'shop.stock']); assert.deepEqual(shop.asked().read.filter(name => name.endsWith('/Till.java')), []);
    fs.rmSync(shop.disk.at(back + 'New.java')); assert.deepEqual(keys(), ['shop.name', 'shop.stock']);
  });

  test(`${framework}: of an open file counts the text that it has now, and after that the one that is saved`, t => {
    const shop = started(t, framework), till = opened(shop.disk, 'till/' + JAVA + 'Till.java'), keys = () => shop.keys(shop.settings);
    assert.deepEqual(keys(), ['shop.name', 'shop.store']);
    shop.start();
    till.edit(shop.unit('Till', 'shop.title').replaceAll('\n', '\r\n'));
    assert.deepEqual(keys(), ['shop.store', 'shop.title']);
    assert.deepEqual(shop.anew(), ['shop.store', 'shop.title']);
    till.edit(shop.unit('Till', 'shop.top'));
    assert.deepEqual(keys(), ['shop.store', 'shop.top']);
    assert.deepEqual(shop.asked(), { read: [], listed: [] });
    // Closed without saving: the file counts again.
    till.isClosed = true; shop.disk.workspace.textDocuments.pop();
    assert.deepEqual(keys(), ['shop.name', 'shop.store']);
    const again = opened(shop.disk, 'till/' + JAVA + 'Till.java');
    again.edit(shop.unit('Till', 'shop.top')); again.save();
    assert.deepEqual(keys(), ['shop.store', 'shop.top']);
    assert.deepEqual(shop.asked().read, ['till/' + JAVA + 'Till.java']);
    shop.disk.workspace.textDocuments.pop();
    assert.deepEqual(keys(), ['shop.store', 'shop.top']);
  });

  test(`${framework}: a changed build file is read again, also when another tool has the project after an import`, t => {
    const shop = started(t, framework), { pom } = FRAMEWORKS[framework], keys = () => shop.keys(shop.settings);
    assert.deepEqual(keys(), ['shop.name', 'shop.store']);
    shop.disk.disk.write('till/pom.xml', PLAIN_POM);
    assert.equal(keys(), undefined);
    shop.start();
    for (let key = 0; key < 5; key++) assert.equal(keys(), undefined);
    assert.deepEqual(shop.asked(), { read: [], listed: [] }, 'an application of another kind costs nothing at each key either');
    shop.disk.app.write('till/pom.xml', pom);
    assert.deepEqual(keys(), ['shop.name', 'shop.store']);
    shop.projects[1].tool = 'gradle';
    assert.equal(keys(), undefined);
    shop.projects[1].tool = 'maven';
    assert.deepEqual(keys(), ['shop.name', 'shop.store']);
  });

  test(`${framework}: nothing is kept where nobody would tell of a change`, t => {
    const shop = started(t, framework, { isWatched: false }), till = path.join(shop.root, 'till', ...JAVA.split('/'), 'Till.java');
    assert.deepEqual(shop.keys(shop.settings), ['shop.name', 'shop.store']);
    fs.writeFileSync(till, shop.unit('Till', 'shop.title'));
    assert.deepEqual(shop.keys(shop.settings), ['shop.store', 'shop.title']);
  });

  test(`${framework}: what changed while the folder was out of the workspace is seen, and what the disk refused once is asked for again`, t => {
    const shop = started(t, framework), { workspace } = shop.disk, { workspaceFolders } = workspace, till = path.join(shop.root, 'till', ...JAVA.split('/'), 'Till.java');
    assert.deepEqual(shop.keys(shop.settings), ['shop.name', 'shop.store']);
    workspace.workspaceFolders = []; shop.disk.fire('folders', {});
    fs.writeFileSync(till, shop.unit('Till', 'shop.title'));
    workspace.workspaceFolders = workspaceFolders; shop.disk.fire('folders', {});
    const counted = fs.readFileSync;
    fs.readFileSync = (file, ...rest) => { if (path.basename(String(file)) !== 'Till.java') return counted(file, ...rest); fs.readFileSync = counted; throw Object.assign(Error('busy'), { code: 'EBUSY', syscall: 'open' }); };
    t.after(() => { fs.readFileSync = counted; });
    assert.equal(shop.keys(shop.settings), undefined);
    assert.deepEqual(shop.keys(shop.settings), ['shop.store', 'shop.title']);
  });
}

test('Quarkus: a mapping that goes on in another file follows this file, and the file of a profile is another file of the settings', t => {
  const mapping = 'package shop;\nimport io.smallrye.config.ConfigMapping;\n@ConfigMapping(prefix = "store")\ninterface Shelf {\n  Limits limits();\n}\n', limits = name => `package shop;\ninterface Limits {\n  int ${name}();\n}\n`;
  const shop = started(t, 'Quarkus', { files: { ['till/' + JAVA + 'Settings.java']: mapping, ['till/' + JAVA + 'Limits.java']: limits('most'), ['till/' + RESOURCES + 'application-dev.properties']: 'store.' } });
  const dev = opened(shop.disk, 'till/' + RESOURCES + 'application-dev.properties');
  assert.deepEqual(shop.keys(dev), ['store.limits.most']);
  shop.start();
  assert.deepEqual(shop.keys(dev), ['store.limits.most']);
  assert.deepEqual(shop.asked(), { read: [], listed: [] });
  shop.disk.disk.write('till/' + JAVA + 'Limits.java', limits('least'));
  assert.deepEqual(shop.keys(dev), ['store.limits.least']);
  assert.deepEqual(shop.asked().read, ['till/' + JAVA + 'Limits.java']);
  const open = opened(shop.disk, 'till/' + JAVA + 'Limits.java');
  open.edit(limits('middle'));
  assert.deepEqual(shop.keys(dev), ['store.limits.middle']);
  assert.deepEqual(shop.asked().read, []);
});
