'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { countedDisk } = require('./helpers/counted-disk');

// Completion in an FXML document over a real module with counted questions to the Java engine and counted folders. Only the Java program that
// opens the class files is a stand-in: it says of each class that it is a control, and which property its source names.

const runs = [], listed = [], { opendirSync } = fs;
fs.opendirSync = (folder, ...rest) => { listed.push(String(folder)); return opendirSync(folder, ...rest); };
const provision = require('../src/java/testing/provision');
provision.execute = async (_java, args) => {
  const inputs = fs.readFileSync(args.at(-1), 'utf8').split('\n').map(line => line.split('\t')).map(([kind, file, name]) => ({ kind, file: Buffer.from(file, 'base64').toString(), name }));
  runs.push(inputs.filter(input => input.kind === 'class').map(input => input.name));
  const output = inputs.flatMap(({ kind, file, name }, index) => {
    if (kind === 'jar') return name === 'javafx.graphics' ? [['class', index, 'javafx/scene/Node', '', true, false, 'Node.java']] : [];
    const property = fs.readFileSync(file, 'utf8');
    return [['class', index, name, 'javafx/scene/Node', true, true, `${name.split('/').at(-1)}.java`], ['member', name, `set${property}`, 'Ljava/lang/String;'], ['member', name, `get${property}`, 'Ljava/lang/String;']];
  }).map(row => row.join('\t')).join('\n');
  return { code: 0, output };
};
const { registerFxmlCompletion } = require('../src/java/javafx-completion');

const SOURCES = 'app/src/main/java/', OUTPUT = 'app/bin/', TILL = 'app/src/main/resources/shop/till.fxml';

function started(t, { isWatched = true, engine = {}, below = '' } = {}) {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rb-fxml-kept-')), root = path.join(base, below, 'shop'), jar = path.join(base, 'libs', 'javafx-graphics-26-win.jar'), jdk = path.join(base, 'jdk');
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  put(jar, 'one'); put(path.join(jdk, 'release'), 'JAVA_VERSION="25.0.1"\n'); put(path.join(jdk, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), '');
  const disk = countedDisk(root, { isWatched }), asked = [], heard = { model: new Set(), engine: new Set() }, on = set => run => { set.add(run); return { dispose: () => set.delete(run) }; };
  put(disk.at(TILL), ''); put(disk.at('app/src/main/java/shop/Badge.java'), 'package shop; class Badge {}'); put(disk.at('app/bin/shop/Badge.class'), 'Label');
  Object.assign(disk.workspace, { isTrusted: true, textDocuments: [], onDidSaveTextDocument: disk.on('saved'), getWorkspaceFolder: () => disk.workspace.workspaceFolders[0], getConfiguration: () => ({ get: () => undefined }) });
  const module = { projects: [path.join(root, 'app')], jars: [jar], pid: 7, isReady: true, ...engine };
  const java = {
    async requestWorkspaceCommand(command) {
      asked.push(command); await undefined;
      if (command === 'java.project.getAll') return module.projects.map(file => disk.uri(file).toString());
      if (command === 'java.project.getClasspaths') return { projectRoot: disk.uri(path.join(root, 'app')).toString(), classpaths: module.jars, modulepaths: [] };
      return { 'org.eclipse.jdt.ls.core.sourcePaths': [path.join(root, 'app', 'src', 'main', 'java')], 'org.eclipse.jdt.ls.core.outputPath': path.join(root, 'app', 'bin'), 'org.eclipse.jdt.ls.core.classpathEntries': [] };
    },
    getState: () => ({ javaHome: jdk, ready: module.isReady }), engineProcess: () => ({ pid: module.pid }), onDidChangeProjects: on(heard.engine), workbench: { onDidChange: on(heard.model) }
  };
  let provider;
  const vscode = { workspace: disk.workspace, languages: { registerCompletionItemProvider: (_selector, value) => { provider = value; return { dispose() {} }; } }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    CompletionItemKind: { Class: 6, Property: 9, Value: 11 }, CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, SnippetString: class { constructor(value) { this.value = value; } } };
  const service = registerFxmlCompletion(vscode, java, {});
  t.after(() => { service.dispose(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }); });
  let text = '';
  const open = name => { const file = disk.at(name); return { uri: disk.uri(file), fileName: file, version: 1, isClosed: false, isDirty: false, getText: () => text, offsetAt: position => position, positionAt: offset => offset }; };
  const document = open(TILL);
  /** The names in the list with the caret at |. */
  const list = async (marked, token) => { text = marked.replace('|', ''); document.version++; return (await provider.provideCompletionItems(document, marked.indexOf('|'), token)).map(item => item.label); };
  const counts = () => ({ asked: asked.splice(0).length, folders: listed.splice(0).filter(folder => folder.startsWith(root)).length, runs: runs.splice(0).length });
  runs.length = 0; listed.length = 0;
  return { disk, list, counts, module, jar, tell: name => { for (const run of heard[name]) run('done'); }, open, documents: disk.workspace.textDocuments, put };
}
const NOTHING = { asked: 0, folders: 0, runs: 0 };
/** Writes a class as a build does it: after its source. */
function built(shop, by, name, property) {
  by.write(`${SOURCES}shop/${name}.java`, `package shop; class ${name} {}`);
  const old = new Date(Date.now() - 5000); fs.utimesSync(shop.disk.at(`${SOURCES}shop/${name}.java`), old, old);
  by.write(`${OUTPUT}shop/${name}.class`, property);
}

test('typing in an FXML document asks the engine once and looks through the compiled classes once', async t => {
  const shop = started(t);
  assert.deepEqual(await shop.list('<B|'), ['shop.Badge']);
  assert.deepEqual(shop.counts(), { asked: 3, folders: 2, runs: 1 });
  for (const name of ['Ba', 'Bad', 'Badg', 'shop.B', 'shop.Ba']) assert.deepEqual(await shop.list(`<${name}|`), ['shop.Badge']);
  for (const name of ['l', 'la', 'lab']) assert.deepEqual(await shop.list(`<shop.Badge ${name}|/>`), ['label']);
  assert.deepEqual(shop.counts(), NOTHING);
});

test('a compiled class that came, went, moved or changed counts at the next key, whoever did it', async t => {
  const shop = started(t), { list } = shop;
  assert.deepEqual(await list('<shop.|'), ['shop.Badge']);
  for (const by of [shop.disk.disk, shop.disk.app]) {
    built(shop, by, 'Button', 'Text');
    assert.deepEqual(await list('<shop.|'), ['shop.Badge', 'shop.Button']);
    by.move(`${OUTPUT}shop/Button.class`, `${OUTPUT}shop/Banner.class`); by.move(`${SOURCES}shop/Button.java`, `${SOURCES}shop/Banner.java`);
    assert.deepEqual(await list('<shop.|'), ['shop.Badge', 'shop.Banner']);
    by.remove(`${OUTPUT}shop/Banner.class`); by.remove(`${SOURCES}shop/Banner.java`);
    assert.deepEqual(await list('<shop.|'), ['shop.Badge']);
    // The whole output goes and comes with a clean build, and only its folder is told.
    by.move('app/bin', 'bin-aside');
    assert.deepEqual(await list('<shop.|'), []);
    by.move('bin-aside', 'app/bin');
    assert.deepEqual(await list('<shop.|'), ['shop.Badge']);
  }
  shop.disk.disk.write(`${OUTPUT}shop/Badge.class`, 'Heading');
  assert.deepEqual(await list('<shop.Badge |/>'), ['heading']);
});

test('the project may stand below a folder whose name is passed over inside of it', async t => {
  const shop = started(t, { below: '.idea' });
  assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge']);
  built(shop, shop.disk.disk, 'Button', 'Text');
  assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge', 'shop.Button']);
  shop.counts(); shop.disk.disk.write('.git/index.lock'); shop.disk.disk.remove('.git/index.lock');
  assert.deepEqual(await shop.list('<shop.B|'), ['shop.Badge', 'shop.Button']);
  assert.deepEqual(shop.counts(), NOTHING);
});

test('a class whose source is edited and not saved, or newer than the class, is left out as before', async t => {
  const shop = started(t), source = shop.open(`${SOURCES}shop/Badge.java`);
  assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge']);
  source.isDirty = true; shop.documents.push(source); shop.counts();
  assert.deepEqual(await shop.list('<shop.B|'), []);
  assert.equal(shop.counts().asked, 0);
  assert.deepEqual(await shop.list('<shop.Ba|'), []);
  assert.deepEqual(shop.counts(), NOTHING);
  source.isDirty = false;
  assert.deepEqual(await shop.list('<shop.B|'), ['shop.Badge']);
  const file = shop.disk.at(`${SOURCES}shop/Badge.java`), later = new Date(Date.now() + 5000);
  fs.utimesSync(file, later, later); shop.disk.fire('saved', source);
  assert.deepEqual(await shop.list('<shop.B|'), []);
});

test('the engine is asked again when the projects, their libraries or the engine are others', async t => {
  const shop = started(t), offered = async (expected, questions, message) => { assert.deepEqual(await shop.list('<shop.|'), expected, message); assert.equal(shop.counts().asked, questions, message); };
  await offered(['shop.Badge'], 3);
  await offered(['shop.Badge'], 0);
  shop.module.jars = []; shop.tell('model');
  await offered([], 2, 'a module without JavaFX');
  await offered([], 0, 'a module without JavaFX costs nothing at each key either');
  shop.module.jars = [shop.jar]; shop.tell('engine');
  await offered(['shop.Badge'], 3);
  shop.module.pid = 8;
  await offered(['shop.Badge'], 3, 'another engine');
  // The library lies outside of the workspace: nobody tells of it.
  fs.rmSync(shop.jar);
  await offered([], 2, 'the library is gone');
  shop.put(shop.jar, 'another one');
  await offered(['shop.Badge'], 3, 'the library is back');
});

test('an engine that still reads the projects is asked again, and so is one behind which something happened meanwhile', async t => {
  const shop = started(t, { engine: { projects: [], isReady: false } });
  assert.deepEqual(await shop.list('<shop.|'), []);
  shop.module.projects = [path.dirname(shop.disk.at('app/src'))];
  assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge']);
  shop.tell('model'); shop.counts();
  const first = shop.list('<shop.|'); shop.tell('model'); await first; shop.counts();
  assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge']);
  assert.equal(shop.counts().asked, 3);
});

test('keys that come before the engine has answered share the one question, also when the first request is given up', async t => {
  const shop = started(t), token = { isCancellationRequested: false }, first = shop.list('<s|', token);
  token.isCancellationRequested = true;
  const second = shop.list('<sh|');
  assert.deepEqual(await first, []);
  assert.deepEqual(await second, ['shop.Badge']);
  assert.equal(shop.counts().asked, 3);
});

test('compiled classes that files.watcherExclude names are looked at each time, but the engine is not asked again', async t => {
  const shop = started(t); shop.disk.workspace.getConfiguration = () => ({ get: key => key === 'watcherExclude' ? { '**/bin/**': true } : undefined }); shop.disk.fire('configuration', { affectsConfiguration: () => true });
  shop.disk.disk.write(`${SOURCES}shop/Button.java`, 'package shop; class Button {}'); assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge']); shop.counts(); fs.writeFileSync(shop.disk.at(`${OUTPUT}shop/Button.class`), 'Text'); assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge', 'shop.Button']);
  fs.rmSync(shop.disk.at(`${OUTPUT}shop/Badge.class`)); assert.deepEqual(await shop.list('<shop.|'), ['shop.Button']); assert.equal(shop.counts().asked, 0);
});

test('nothing is kept where nobody would tell of a change', async t => {
  const shop = started(t, { isWatched: false });
  assert.deepEqual(await shop.list('<shop.|'), ['shop.Badge']);
  fs.rmSync(shop.disk.at('app/bin/shop/Badge.class'));
  assert.deepEqual(await shop.list('<shop.|'), []);
  assert.equal(shop.counts().asked, 6);
});
