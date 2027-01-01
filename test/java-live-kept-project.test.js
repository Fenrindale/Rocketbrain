'use strict';

// What the inspections of the open Java files (src/inspections/java-live.js) read of the project, and when: once, and then again only after
// something happened to it. The model of the projects (src/java/workbench.js) and the names of the modules (src/find-in-files-vscode.js) are
// the real ones. The editor, its searches and the inspector are stand-ins that count.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { fakeVscode, fixture } = require('./java-workbench-fixture');
const { countedDisk } = require('./helpers/counted-disk');
const { registerFindInFiles } = require('../src/find-in-files-vscode');
const { problemTable } = require('../src/inspections/checks');
const { registerLiveInspections } = require('../src/inspections/java-live');
const { PROJECT_DEFAULT, inspections: catalog, newProfile, toolState } = require('../src/inspections/profile');
const { registerJavaWorkbench } = require('../src/java/workbench');

const table = problemTable(), checked = catalog('java').filter(row => table[`own:${row.id}`]), wait = time => new Promise(resolve => { setTimeout(resolve, time); });
async function until(check, what) { const end = Date.now() + 10_000; for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw Error(`It did not happen: ${what ?? check}`); await wait(5); } }
class Position { constructor(line, character) { this.line = line; this.character = character; } } class Range { constructor(start, end) { this.start = start; this.end = end; } }
class Kind { constructor(value) { this.value = value; } contains(other) { return other.value === this.value; } }

/**
 * A Maven project with src/main/java/demo/Main.java. isLoud: the model tells of a change after every look, also when nothing is new, as it
 * did for a long time. engine: what the Java engine answers besides; answers: what the inspector does with the next requests, or a
 * promise of it.
 */
function world(t, { isLoud = false, engine = {}, files = {}, answers = [], delay = 5, settled = 60, unused = true } = {}) {
  const f = fixture(t), host = fakeVscode(f), view = countedDisk(f.root), { vscode, java } = host, root = f.root, texts = new Map(), visible = [], asked = [], said = [], told = new vscode.EventEmitter(); for (const [name, text] of Object.entries(files)) view.disk.write(name, text);
  const { requestWorkspaceCommand } = java; java.requestWorkspaceCommand = async (name, args) => { const own = await engine[name]?.(...args); if (own === undefined) return requestWorkspaceCommand(name, args); host.requests.push({ name, args }); return own; }; java.start = async () => {}; java.projectSdks = { list: () => [], current: () => '' }; if (engine.state) java.getState = () => ({ javaHome: f.javaHome, ...engine.state });
  Object.assign(vscode, { Position, Range, Selection: Range, Diagnostic: class {}, CodeActionKind: { QuickFix: new Kind('quickfix'), RefactorRewrite: new Kind('refactor.rewrite') }, CodeActionTriggerKind: { Invoke: 1, Automatic: 2 }, CodeAction: class {}, WorkspaceEdit: class {}, RelativePattern: class { constructor(base, pattern) { this.base = base.fsPath; this.pattern = pattern; } } });
  Object.assign(vscode.workspace, view.workspace, { name: 'shop', onDidChangeTextDocument: view.on('text'), onDidCloseTextDocument: view.on('close'), onDidSaveTextDocument: view.on('save') }); Object.defineProperty(vscode.workspace, 'textDocuments', { get: () => [...texts.values()] });
  Object.assign(vscode.languages, { createDiagnosticCollection: () => ({ set() {}, delete() {}, dispose() {} }), registerCodeActionsProvider: () => ({ dispose() {} }) }); Object.assign(vscode.window, { onDidChangeVisibleTextEditors: view.on('visible') }); Object.defineProperty(vscode.window, 'visibleTextEditors', { get: () => visible });
  const workbench = registerJavaWorkbench(host.context, vscode, java, { appendLine: text => said.push(text) }, { runner: host.runner }), profile = newProfile(PROJECT_DEFAULT); if (!unused) profile.tools.unused = { on: false, level: 'WARNING', highlight: '', rest: false, scopes: [], kept: [] };
  java.workbench = isLoud ? { getSnapshot: workbench.getSnapshot, onDidChange: run => { workbench.onDidChange(run); return told.event(run); }, refresh: async () => { const answer = await workbench.refresh(); told.fire(); return answer; } } : workbench;
  const names = registerFindInFiles({ subscriptions: [] }, vscode, { project: { availableSourceRoots: async () => [] }, fileScopes: { snapshot: () => ({ scopes: [] }) }, projectView: { selection: [] }, getMode: () => 'java' });
  const active = () => ({ order: [], tools: Object.fromEntries(checked.map(row => [row.id, toolState(profile, row)])) }); let inspector;
  const part = registerLiveInspections({ subscriptions: [], globalStorageUri: view.uri(path.join(f.parent, 'global')) }, vscode, { java, delay, quiet: 20, settled, engine: () => undefined, output: { appendLine: text => said.push(text) }, inspections: { mode: () => 'java', active, ready: Promise.resolve(), onDidChange: view.on('profile'), filesInScopes: async () => ({}), takeOver() {} },
    create: options => { inspector = options; return { dispose() {}, inspect: async request => { asked.push(request); return { files: new Map(), owners: new Map(), isBroken: false, isLater: false, ...await answers.shift() }; } }; } });
  t.after(async () => { part.dispose(); names.dispose(); await workbench.dispose?.(); assert.deepEqual(said, []); });
  const open = name => { const file = view.at(name); if (texts.has(file)) return texts.get(file); let text = fs.readFileSync(file, 'utf8');
    const document = { uri: view.uri(file), languageId: file.endsWith('.java') ? 'java' : 'plaintext', version: 1, isClosed: false, isDirty: false, getText: () => text, offsetAt: () => 0, positionAt: () => new Position(0, 0),
      set(value) { text = value; document.version++; document.isDirty = true; view.fire('text', { document, contentChanges: [{}] }); }, save() { fs.writeFileSync(file, text); document.isDirty = false; view.fire('save', document); view.fire('disk changed', document.uri); } }; texts.set(file, document); return document; };
  const show = (...list) => { const documents = list.map(open); visible.splice(0, visible.length, ...documents.map(document => ({ document }))); view.fire('visible'); return documents; };
  /** The requests from here on, and what was read for them. */
  const count = () => { const from = [asked.length, view.searches.length, host.requests.length]; return () => ({ asked: asked.length - from[0], searches: view.searches.length - from[1], engine: host.requests.length - from[2] }); };
  const calm = async () => { for (let before = -1; before !== asked.length;) { before = asked.length; await wait(120); } };
  // What a request says of the project: the files that may name classes, and the folders and libraries of the module of its file.
  const naming = request => request.texts.filter(file => fs.existsSync(file)).map(file => path.relative(root, file).replaceAll('\\', '/')).sort();
  const next = async (file, run, what = 'another request') => { const from = asked.length; await run(); return until(() => asked.slice(from).findLast(request => request.path === file.uri.fsPath), what); };
  return { ...view, f, root, vscode, java, workbench, part, asked, open, show, count, calm, naming, next, ready: () => inspector.onReady(), last: () => asked.at(-1) };
}
const MAIN = 'src/main/java/demo/Main.java', two = (f, extra) => ({ 'java.project.getAll': () => [f.uri, extra()].filter(Boolean) });

for (const isLoud of [false, true]) test(`typing reads nothing of the project again${isLoud ? ', also when the model tells after every look' : ''}`, async t => {
  const view = world(t, { isLoud, files: { 'src/main/resources/beans.xml': '<beans/>', 'src/main/java/demo/Desk.java': 'package demo; class Desk {}' } }), [main, desk] = view.show(MAIN, 'src/main/java/demo/Desk.java'); await until(() => view.asked.length >= 2); await view.calm();
  assert.deepEqual(view.naming(view.last()), ['pom.xml', 'src/main/resources/beans.xml']); assert.deepEqual(view.last().modules[0].roots, [view.at('src/main/java')]);
  assert.deepEqual(view.searches.map(search => search.pattern), ['**/{pom.xml,build.gradle,build.gradle.kts,*.iml}', '**/*'], 'one search for the modules and one for the files'); const atRest = view.asked.length; await wait(1300); assert.equal(view.asked.length, atRest, 'at rest nothing is inspected again');
  const read = [], inside = file => { if (typeof file === 'string' && file.startsWith(view.root)) read.push(file); }, reads = [fs.promises, fs].flatMap(from => ['readFile', 'readFileSync', 'readdir', 'readdirSync'].filter(name => from[name]).map(name => { const whole = from[name]; return t.mock.method(from, name, (file, ...rest) => { inside(file); return whole.call(from, file, ...rest); }); }));
  const now = view.count();
  for (let key = 1; key <= 30; key++) { const text = `package demo; class Main { int a${key}; }`; const request = await view.next(main, () => main.set(text)); assert.equal(request.text, text); assert.equal(request.texts, view.last().texts, 'the same list'); if (key % 10 === 0) { await wait(450); } }
  assert.deepEqual(now(), { asked: 30, searches: 0, engine: 0 }); assert.deepEqual(read, []);
  // A save makes the uses in other files old, and nothing else. The model looks into the saved file for its package.
  main.save(); await view.calm(); assert.deepEqual([now().searches, now().engine], [0, 0]); assert.deepEqual(read.filter(file => file !== main.uri.fsPath), []); assert.ok(now().asked > 30); assert.equal(view.last().path, desk.uri.fsPath); for (const item of reads) item.mock.restore();
});

test('a file that may name classes is there, gone or called otherwise at the next request, whoever did it', async t => {
  const view = world(t), [main] = view.show(MAIN); await until(() => view.asked.length); await view.calm(); let number = 0; const typed = async () => view.naming(await view.next(main, () => main.set(`class Main { int a${++number}; }`)));
  for (const by of [view.app, view.disk]) {
    by.write('src/main/resources/a.xml', '<a/>'); assert.deepEqual(await typed(), ['pom.xml', 'src/main/resources/a.xml']); by.move('src/main/resources/a.xml', 'src/main/resources/b.yml'); assert.deepEqual(await typed(), ['pom.xml', 'src/main/resources/b.yml']);
    // A folder moves with the file in it.
    by.move('src/main/resources', 'src/main/config'); assert.deepEqual(await typed(), ['pom.xml', 'src/main/config/b.yml']); by.remove('src/main/config'); assert.deepEqual(await typed(), ['pom.xml']);
  }
  await view.calm(); const now = view.count(), asked = view.asked.length; view.disk.write('src/main/resources/a.xml', '<a/>'); await until(() => view.asked.length > asked, 'without a key the shown file is inspected again as well'); assert.deepEqual(view.naming(view.last()), ['pom.xml', 'src/main/resources/a.xml']); await view.calm(); assert.equal(now().searches, 1);
  // What a program writes while it runs is none of it.
  const quiet = view.count(); view.disk.write('target/classes/a.xml', '<a/>'); view.disk.write('logs.txt', '1'); view.disk.write('logs.txt', '2'); view.disk.remove('logs.txt'); view.disk.remove('target'); await view.calm(); assert.deepEqual(quiet(), { asked: 0, searches: 0, engine: 0 });
});

test('another text of a file in the project makes the uses old, and the inspector is told to look at once', async t => {
  const view = world(t, { files: { 'src/main/resources/a.xml': '<a/>', 'src/main/java/demo/Desk.java': 'package demo; class Desk {}' } }), [main, desk] = view.show(MAIN, 'src/main/java/demo/Desk.java'), extra = request => request.texts.filter(file => !fs.existsSync(file)); await until(() => view.asked.length >= 2); await view.calm();
  const now = view.count();
  const first = extra(await view.next(main, () => view.disk.write('src/main/resources/a.xml', '<b/>'))), second = extra(await view.next(main, () => view.disk.write('src/main/java/demo/Desk.java', 'package demo; class Desk { Main main; }'))); assert.deepEqual([first.length, second.length], [1, 1]); assert.notDeepEqual(first, second, 'another list starts a look');
  await view.calm(); assert.deepEqual([now().searches, now().engine], [0, 0]); assert.deepEqual(extra(await view.next(main, () => main.set('class Main {}'))), extra(view.last()));
  // The saved file itself has shown what it says already.
  const saved = view.count(); desk.set('package demo; class Desk { int a; }'); await until(() => saved().asked === 1); view.show(MAIN); desk.save(); await view.calm(); assert.ok(view.asked.slice(-saved().asked + 1).every(request => request.path === main.uri.fsPath));
  // A file that was hidden meanwhile is inspected when it is shown again.
  view.disk.write('src/main/resources/a.xml', '<c/>'); await view.calm(); await view.next(desk, () => view.show('src/main/java/demo/Desk.java'));
});

test('a module that comes or goes is there at the next request, with its files', async t => {
  let extra; const f = {}, view = world(t, { engine: { 'java.project.getAll': () => extra && [f.uri, extra], 'java.project.getSettings': (uri, keys) => uri === extra ? { [keys[0]]: [view.at('api/src/main/java')], [keys[2]]: view.at('api/target/classes'), [keys[3]]: ['java'], [keys[5]]: '21' } : undefined, 'java.project.getClasspaths': uri => uri === extra ? { classpaths: [], modulepaths: [] } : undefined }, files: { 'api/src/main/java/api/Api.java': 'package api; class Api {}' } });
  f.uri = view.f.uri; const [main] = view.show(MAIN); await until(() => view.asked.length); await view.calm(); assert.equal(view.last().modules.length, 1);
  view.disk.write('api/pom.xml', '<project/>'); await view.calm(); assert.deepEqual(view.naming(view.last()), ['api/pom.xml', 'pom.xml']); assert.equal(view.last().modules.length, 1, 'the engine has not read it yet');
  // The engine reads the build when it is reloaded, and the model tells of it.
  extra = view.uri(view.at('api')).toString(); await view.workbench.refresh(); await view.calm(); assert.equal(view.last().path, main.uri.fsPath); assert.deepEqual(view.last().modules.map(item => item.roots), [[view.at('src/main/java')], [view.at('api/src/main/java')]]);
  const [api] = view.show('api/src/main/java/api/Api.java'); await until(() => view.last().path === api.uri.fsPath); assert.deepEqual(view.last().modules[0].roots, [view.at('api/src/main/java')]); await view.calm();
  const quiet = view.count(); await view.workbench.refresh(); await view.calm(); assert.deepEqual([quiet().asked, quiet().searches], [0, 0], 'the same model again');
  extra = undefined; view.show(MAIN); await view.calm(); view.disk.remove('api'); await until(() => view.last().modules.length === 1 && view.naming(view.last()).length === 1); await view.calm(); assert.equal(view.last().modules.length, 1); assert.deepEqual(view.naming(view.last()), ['pom.xml']);
});

test('libraries that only the tests see are noticed although the model does not name them', async t => {
  let jar = 'one.jar'; const engine = { state: { projectAnalysis: { active: false, generation: 1 } }, 'java.project.getClasspaths': (uri, { scope }) => scope === 'test' ? { classpaths: [path.resolve('/lib', jar)], modulepaths: [] } : undefined }, view = world(t, { engine }), [main] = view.show(MAIN), libraries = () => view.last().modules[0].classpath.map(file => path.basename(file)); await until(() => view.asked.length); await view.calm(); assert.deepEqual(libraries(), ['library.jar', 'one.jar']);
  // The build is reloaded: the engine was at work, which it says, and has another library then, which it doesn't.
  jar = 'two.jar'; engine.state.projectAnalysis = { active: true, generation: 2 }; await view.next(main, () => main.set('class Main { }')); engine.state.projectAnalysis = { active: false, generation: 2 }; await view.next(main, () => main.set('class Main {  }')); await until(() => libraries().includes('two.jar')); await view.calm(); assert.deepEqual(libraries(), ['library.jar', 'two.jar']);
  const now = view.count(); await view.next(main, () => main.set('class Main {   }')); await view.calm(); assert.deepEqual(now(), { asked: 1, searches: 0, engine: 0 });
});

test('a file of a module is taken over by the engine a while later, and is looked at a second time then', async t => {
  let jar = 'one.jar'; const view = world(t, { settled: 400, engine: { 'java.project.getClasspaths': (uri, { scope }) => scope === 'test' ? undefined : { classpaths: [path.resolve('/lib', jar)], modulepaths: [] } } }); view.show(MAIN); await until(() => view.asked.length); await view.calm(); assert.ok(view.last().modules[0].classpath.some(file => file.endsWith('one.jar')));
  view.disk.write('.idea/libraries/more.xml', '<component/>'); await wait(100); jar = 'two.jar'; await until(() => view.last().modules[0].classpath.some(file => file.endsWith('two.jar'))); await wait(600); await view.calm(); const now = view.count(); await wait(500); assert.deepEqual(now(), { asked: 0, searches: 0, engine: 0 });
});

test('a source folder that was missing is taken in when it comes', async t => {
  const view = world(t, { engine: { 'java.project.getSettings': (uri, keys) => ({ [keys[0]]: [view.at('src/main/java'), view.at('target/generated-sources/annotations')], [keys[2]]: view.at('target/classes'), [keys[3]]: ['java'], [keys[5]]: '21' }) } }); view.show(MAIN); await until(() => view.asked.length); await view.calm(); assert.equal(view.last().modules[0].roots.length, 1);
  view.disk.write('target/generated-sources/annotations/demo/Made.java', 'package demo; class Made {}'); view.fire('disk new', view.uri(view.at('target'))); await view.calm(); assert.equal(view.last().modules[0].roots.length, 2);
});

test('other folders of the project, other excluded files and another profile are followed', async t => {
  const view = world(t, { files: { 'src/main/resources/a.xml': '<a/>' } }), [main] = view.show(MAIN); await until(() => view.asked.length); await view.calm();
  let now = view.count(); view.fire('profile'); await view.calm(); assert.deepEqual(now(), { asked: 1, searches: 0, engine: 0 });
  now = view.count(); view.fire('configuration', { affectsConfiguration: name => name === 'files.exclude' }); await view.calm(); assert.deepEqual([now().asked, now().searches], [1, 2]);
  now = view.count(); view.fire('folders', { added: [], removed: [] }); await view.calm(); assert.equal(now().asked, 1); assert.ok(now().engine > 0); assert.equal(now().searches, 2);
  // Once the feature is gone, nothing of this wakes it.
  view.part.dispose(); now = view.count(); view.disk.write('src/main/resources/b.xml', '<b/>'); view.fire('folders', { added: [], removed: [] }); main.set('class Main {}'); await view.calm(); assert.equal(now().asked, 0);
});

test('without the inspection for unused code the files are not searched for', async t => {
  const view = world(t, { unused: false }), [main] = view.show(MAIN); await until(() => view.asked.length); await view.calm(); view.disk.write('src/main/resources/a.xml', '<a/>'); await view.next(main, () => main.set('class Main { }')); assert.deepEqual(view.naming(view.last()), []); assert.ok(!view.searches.some(search => search.pattern === '**/*'));
});

test('an inspector that does not know the project yet is asked again, also when it never says that it is ready', async t => {
  const view = world(t, { answers: [{ isLater: true }, { isLater: true }] }), [main] = view.show(MAIN); await until(() => view.asked.length === 1); view.ready(); await until(() => view.asked.length === 2); await wait(300); assert.equal(view.asked.length, 2); await until(() => view.asked.length === 3); assert.equal(view.last().path, main.uri.fsPath); await wait(2300); assert.equal(view.asked.length, 3, 'it knows it now');
});

test('a program that makes and deletes a file all the time has nothing read again', async t => {
  let isSlow = false; const view = world(t, { files: { 'src/main/resources/a.xml': '<a/>' }, engine: { 'java.project.getClasspaths': async () => { if (isSlow) await wait(60); return undefined; } } }), { findFiles } = view.vscode.workspace; view.show(MAIN); await until(() => view.asked.length); await view.calm();
  isSlow = true; view.vscode.workspace.findFiles = async (...args) => { await wait(60); return findFiles(...args); }; const busy = async () => { for (let at = 0; at < 25; at++) { view.disk.write('data/app.db-journal', ''); await wait(5); view.disk.remove('data/app.db-journal'); await wait(5); } await view.calm(); };
  // The first event makes the list of files old, the second one the whole project. Both are read once, though the journal goes meanwhile.
  let now = view.count(); view.disk.write('src/main/resources/b.xml', '<b/>'); await busy(); assert.equal(now().searches, 1); assert.ok(now().asked <= 2, `${now().asked} inspections`); assert.deepEqual(view.naming(view.last()), ['pom.xml', 'src/main/resources/a.xml', 'src/main/resources/b.xml']);
  now = view.count(); view.fire('configuration', { affectsConfiguration: name => name === 'files.exclude' }); await busy(); assert.equal(now().searches, 2); assert.ok(now().asked <= 2, `${now().asked} inspections`); assert.ok(now().engine <= 6, `${now().engine} requests, more than for one reading`);
  // A folder that goes while the files are looked for is not missed.
  view.disk.write('src/main/config/c.xml', '<c/>'); await wait(30); view.disk.remove('src/main/config'); await view.calm(); assert.deepEqual(view.naming(view.last()), ['pom.xml', 'src/main/resources/a.xml', 'src/main/resources/b.xml']);
});

test('a text that was typed is inspected although other files change all the time', async t => {
  const view = world(t, { delay: 150, files: { 'src/main/resources/a.xml': '<a/>' } }), [main] = view.show(MAIN); await until(() => view.asked.length); await wait(400); await view.calm();
  main.set('class Main { int typed; }'); let isSeen = false; for (let at = 0; at < 30 && !isSeen; at++) { view.disk.write('src/main/resources/a.xml', `<a at="${at}"/>`); await wait(20); isSeen = view.last().text.includes('typed'); } assert.ok(isSeen); await wait(300);
});

test('a file that is saved while it is inspected is not inspected once more', async t => {
  let answer; const view = world(t, { answers: [undefined, new Promise(resolve => { answer = resolve; })] }), [main] = view.show(MAIN); await until(() => view.asked.length); await view.calm();
  const now = view.count(); await view.next(main, () => main.set('class Main { int a; }')); main.save(); answer({}); await view.calm(); assert.equal((await view.part.inspect(main)).version, main.version); assert.equal(now().asked, 1);
  // Another file that changes meanwhile makes the answer old.
  await view.next(main, () => { main.set('class Main { int b; }'); }); view.disk.write('src/main/java/demo/Desk.java', 'package demo; class Desk {}'); await view.calm(); assert.equal(now().asked, 3);
});

test('an engine that begins to read a build while the project is read here is asked again when it is done', async t => {
  let jar = 'one.jar', isReloaded = false; const engine = { state: { projectAnalysis: { active: false, generation: 1 } }, 'java.project.getClasspaths': async (uri, { scope }) => {
    if (scope !== 'test') return undefined; if (isReloaded) { isReloaded = false; engine.state.projectAnalysis = { active: true, generation: 2 }; } return { classpaths: [path.resolve('/lib', jar)], modulepaths: [] };
  } }, view = world(t, { engine }), [main] = view.show(MAIN), libraries = () => view.last().modules[0].classpath.map(file => path.basename(file)); await until(() => view.asked.length); await view.calm();
  isReloaded = true; view.disk.write('web/pom.xml', '<project/>'); await view.calm(); assert.equal(engine.state.projectAnalysis.active, true); assert.deepEqual(libraries(), ['library.jar', 'one.jar']);
  jar = 'two.jar'; engine.state.projectAnalysis = { active: false, generation: 2 }; await view.next(main, () => main.set('class Main { }')); await until(() => libraries().includes('two.jar')); await view.calm();
  const now = view.count(); await view.next(main, () => main.set('class Main {  }')); await view.calm(); assert.deepEqual(now(), { asked: 1, searches: 0, engine: 0 });
});

test('the second look after a file of a module is not left out while the project is still being read', async t => {
  let jar = 'one.jar', isSlow = false; const view = world(t, { settled: 60, engine: { 'java.project.getClasspaths': async (uri, { scope }) => { const own = jar; if (scope === 'test') return undefined; if (isSlow) await wait(250); return { classpaths: [path.resolve('/lib', own)], modulepaths: [] }; } } }); view.show(MAIN); await until(() => view.asked.length); await view.calm();
  isSlow = true; view.disk.write('.idea/libraries/more.xml', '<component/>'); await wait(120); jar = 'two.jar'; await until(() => view.last().modules[0].classpath.some(file => file.endsWith('two.jar')));
});
