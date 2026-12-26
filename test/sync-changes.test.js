'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { HIDE, KEY, meaningOf, registerSyncChanges } = require('../src/java/sync-changes-vscode');

const POM = '<project>\n  <artifactId>shop</artifactId>\n</project>\n', NEWER = POM.replace('shop', 'store');
const until = async (what, ms = 4000) => { const end = Date.now() + ms; while (!what()) { if (Date.now() > end) assert.fail(`not in time: ${what}`); await new Promise(resolve => setTimeout(resolve, 5)); } };
const rest = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A window over real files, with the events of the editor and of the disk told by hand. */
async function place(t, { when, projects = [['app', 'maven']], quiet = { outside: 20, inside: 60 } } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sync-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const events = {}, event = name => run => { (events[name] ??= new Set()).add(run); return { dispose: () => events[name].delete(run) }; }, fire = (name, value) => { for (const run of [...events[name] ?? []]) run(value); };
  const uri = file => ({ scheme: 'file', fsPath: file, toString: () => file }), handlers = new Map(), documents = [], model = { projects: [] }, loads = [], listeners = new Set();
  const own = { root, shown: '', loads, documents, isFree: true, settings: { syncAfterChanges: when }, fails: false };
  for (const [name, tool] of projects) {
    const folder = path.join(root, name); fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, tool === 'maven' ? 'pom.xml' : 'build.gradle'), tool === 'maven' ? POM : "plugins { id 'java' }\n");
    model.projects.push({ root: folder, tool });
  }
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root) }], textDocuments: documents,
      getConfiguration: section => ({ get: (key, fallback) => (section === 'rocketbrain.java.build' ? own.settings[key] : undefined) ?? fallback }),
      createFileSystemWatcher: () => ({ onDidCreate: event('new'), onDidDelete: event('gone'), onDidChange: event('disk'), dispose() {} }),
      ...Object.fromEntries(['onDidChangeTextDocument', 'onDidCloseTextDocument', 'onDidChangeConfiguration', 'onDidGrantWorkspaceTrust', 'onDidChangeWorkspaceFolders'].map(name => [name, event(name)])) },
    commands: { registerCommand(id, run) { handlers.set(id, run); return { dispose: () => handlers.delete(id) }; }, async executeCommand(id, key, value) { if (id === 'setContext' && key === KEY) own.shown = value; } }
  };
  const workbench = { getSnapshot: () => ({ buildReadings: 0, projects: model.projects.map(project => ({ ...project })) }), onDidChange: event('model'), placeOf: file => file, canReload: () => own.isFree,
    onReload(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; } };
  own.reload = async (roots, tool) => { const ends = [...listeners].map(listener => listener({ roots, tool })); await rest(5); for (const end of ends) await end?.(); };
  own.service = registerSyncChanges(vscode, workbench, async files => { loads.push(files.map(file => path.relative(root, file.path).replaceAll('\\', '/'))); if (own.fails) return false; await own.reload([...new Set(files.map(file => file.root))], files[0].tool); return true; }, { quiet, again: 15 });
  t.after(() => own.service.dispose());
  own.file = name => path.join(root, ...name.split('/'));
  own.open = name => { const file = own.file(name), document = { uri: uri(file), text: fs.readFileSync(file, 'utf8'), isDirty: false, isClosed: false, getText() { return this.text; } }; documents.push(document); return document; };
  // As Code OSS tells it: the first change of a saved document comes before the document counts as changed, then an event without a change.
  own.type = (document, text) => { document.text = text; fire('onDidChangeTextDocument', { document }); if (document.isDirty) return; setImmediate(() => { document.isDirty = true; fire('onDidChangeTextDocument', { document }); }); };
  own.save = document => { fs.writeFileSync(document.uri.fsPath, document.text); document.isDirty = false; fire('disk', document.uri); };
  own.reread = document => fire('onDidChangeTextDocument', { document });
  own.write = (name, text) => { const file = own.file(name), isNew = !fs.existsSync(file); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); fire(isNew ? 'new' : 'disk', uri(file)); };
  own.press = id => handlers.get(id)();
  own.found = (name, tool) => { model.projects.push({ root: own.file(name), tool }); fire('model'); };
  // The first reading of the files is through.
  await rest(60); return own;
}

test('blanks and comments of a build file say nothing', () => {
  const same = (name, one, other) => assert.equal(meaningOf(name, one), meaningOf(name, other)), other = (name, one, two) => assert.notEqual(meaningOf(name, one), meaningOf(name, two));
  same('pom.xml', POM, '<project>\r\n\r\n<!-- the shop -->\r\n<artifactId> shop </artifactId></project>'); other('pom.xml', POM, NEWER);
  same('build.gradle', "a {\n  b 'c'\n}\n", "// first\na {\n\n  b 'c' /* no */\n}"); other('build.gradle', "url 'http://a'", "url 'http://b'");
  other('build.gradle', "b 'c  d'", "b 'c d'"); other('build.gradle', 'a b', 'ab');
  same('gradle.properties', 'a=1\n# note\n\nb=2', 'a=1\r\nb=2\r\n'); other('gradle.properties', 'a=1', 'a=2');
});

test('the bar comes while a build file is typed, goes when the text is as it was and after the sync', async t => {
  const own = await place(t), document = own.open('app/pom.xml');
  assert.equal(own.shown, '');
  own.type(document, NEWER); await until(() => own.shown === 'Maven');
  own.type(document, POM); await until(() => own.shown === '');
  own.type(document, `${POM}<!-- a word -->\n`); await rest(30); assert.equal(own.shown, '');
  own.type(document, NEWER); await until(() => own.shown === 'Maven');
  // Typed text waits for the press, also when it was saved.
  own.save(document); await rest(120); assert.equal(own.shown, 'Maven'); assert.deepEqual(own.loads, []);
  assert.equal(await own.press(KEY), true); assert.deepEqual(own.loads, [['app/pom.xml']]); assert.equal(own.shown, '');
  assert.equal(await own.press(KEY), false); assert.equal(own.loads.length, 1);
});

test('the bar put away comes back with the next change', async t => {
  const own = await place(t), document = own.open('app/pom.xml');
  own.type(document, NEWER); await until(() => own.shown === 'Maven');
  own.press(HIDE); assert.equal(own.shown, '');
  own.save(document); await rest(30); assert.equal(own.shown, '');
  own.type(document, NEWER.replace('store', 'stores')); await until(() => own.shown === 'Maven');
});

test('what another program wrote is loaded by itself, and what somebody types only when that was chosen', async t => {
  const own = await place(t); own.isFree = false;
  own.write('app/pom.xml', NEWER); await until(() => own.shown === 'Maven');
  // A build that runs is waited for.
  await rest(60); assert.deepEqual(own.loads, []); own.isFree = true;
  await until(() => own.loads.length === 1); await until(() => own.shown === '');

  const never = await place(t, { when: 'never' }); never.write('app/pom.xml', NEWER); await until(() => never.shown === 'Maven'); await rest(80); assert.deepEqual(never.loads, []);

  const any = await place(t, { when: 'any' }), document = any.open('app/pom.xml');
  any.type(document, NEWER); await until(() => any.shown === 'Maven'); assert.deepEqual(any.loads, []);
  any.save(document); await until(() => any.loads.length === 1);
});

test('one change of a saved file is not taken for one from outside, also when it is saved later', async t => {
  const p = await place(t), document = p.open('app/pom.xml'); p.type(document, NEWER); await until(() => p.shown === 'Maven'); await rest(80); assert.deepEqual(p.loads, []);
  p.save(document); await rest(80); assert.deepEqual(p.loads, []); assert.equal(p.shown, 'Maven');
  // An open file that another program wrote is read by the editor again: that is no typing.
  const other = await place(t), open = other.open('app/pom.xml'); other.write('app/pom.xml', NEWER); open.text = NEWER; other.reread(open); await until(() => other.loads.length === 1);
});

test('an outside change beside typed text waits for the press', async t => {
  const own = await place(t, { projects: [['app', 'maven'], ['web', 'gradle']] }), document = own.open('app/pom.xml');
  own.type(document, NEWER); await until(() => own.shown === 'Maven');
  own.write('web/gradle.properties', 'a=1\n'); await until(() => own.shown === 'Maven and Gradle');
  await rest(80); assert.deepEqual(own.loads, []);
});

test('a reload from the Maven window counts, one that failed leaves the bar', async t => {
  const own = await place(t), document = own.open('app/pom.xml');
  own.type(document, NEWER); await until(() => own.shown === 'Maven'); own.save(document);
  own.fails = true; assert.equal(await own.press(KEY), false); assert.equal(own.shown, 'Maven');
  await own.reload([own.file('app')], 'maven'); assert.equal(own.shown, '');
  // Text that is not on the disk was not loaded.
  own.type(document, POM); await until(() => own.shown === 'Maven');
  await own.reload([own.file('app')], 'maven'); assert.equal(own.shown, 'Maven');
});

test('a reload of a Gradle build covers the projects in it, and a project that comes later counts from then on', async t => {
  const own = await place(t, { when: 'never', projects: [['web', 'gradle'], ['web/core', 'gradle'], ['app', 'maven']] });
  own.write('web/core/build.gradle', "plugins { id 'java-library' }\n"); await until(() => own.shown === 'Gradle');
  await own.reload([own.file('web')], 'gradle'); assert.equal(own.shown, '');
  fs.mkdirSync(own.file('late')); fs.writeFileSync(own.file('late/pom.xml'), POM); own.found('late', 'maven'); await rest(40); assert.equal(own.shown, '');
  own.write('late/pom.xml', NEWER); await until(() => own.shown === 'Maven');
});
