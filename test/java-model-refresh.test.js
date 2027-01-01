'use strict';

// The model of the Java projects (src/java/workbench.js, workbench-model.js, model-renewal.js): a refresh reads only what changed, tells a
// change only when there is one, lets the rest of the window run, and the model follows the disk without being asked again and again.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const M = require('../src/java/workbench-model');
const { createModelRenewal } = require('../src/java/model-renewal');
const { registerJavaWorkbench } = require('../src/java/workbench');
const F = require('./java-workbench-fixture');
const { rename } = require('./helpers/counted-disk');

const uriOf = file => ({ scheme: 'file', authority: '', fsPath: file, toString: () => pathToFileURL(file).href });
async function until(check, time = 15_000) { for (const end = Date.now() + time; ;) { const value = check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen.'); await wait(10); } }

/** Counts the files under a folder whose text is read, one name for each time. */
function readsOf(t, root) {
  const read = [];
  for (const [owner, name] of [[fs, 'readFileSync'], [fs.promises, 'readFile']]) {
    const own = owner[name];
    owner[name] = function (file, ...rest) { if (typeof file === 'string' && !path.relative(root, file).startsWith('..')) read.push(path.basename(file)); return own.call(this, file, ...rest); };
    t.after(() => { owner[name] = own; });
  }
  return read;
}
/** The events of the disk and of the documents, which the shared stand-in for VS Code doesn't have. */
function withEvents(vscode) {
  const events = {}, on = name => run => { (events[name] ??= []).push(run); return { dispose() { events[name] = events[name].filter(item => item !== run); } }; };
  Object.assign(vscode.workspace, { onDidChangeTextDocument: on('edit'), onDidCloseTextDocument: on('close'),
    createFileSystemWatcher: (pattern, noCreate, noChange, noDelete) => ({ onDidCreate: noCreate ? undefined : on('new'), onDidChange: noChange ? undefined : on('changed'), onDidDelete: noDelete ? undefined : on('gone'), dispose() {} }) });
  return (name, value) => { for (const run of [...events[name] ?? []]) run(value); };
}
function opened(t, options) {
  const f = F.fixture(t, options), s = F.fakeVscode(f), fire = withEvents(s.vscode), engine = { state: 'running', ready: true, javaHome: f.javaHome };
  s.java.getState = () => engine; const hearing = [], say = what => { for (const listener of hearing) listener(what); };
  s.java.onDidChangeProjects = listener => { hearing.push(listener); return { dispose() {} }; }; options?.before?.(s, f);
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }), told = [];
  api.onDidChange(() => told.push(api.getSnapshot().projects)); t.after(() => api.dispose());
  const at = (...names) => path.join(f.source, ...names), asked = name => s.requests.filter(item => item.name === name).length;
  const packages = (projects = api.getSnapshot().projects) => Object.fromEntries((projects[0]?.sourceRoots[0]?.packages ?? []).map(item => [item.name, item.files.map(file => file.name).sort()]));
  // What a window that starts now would read.
  const fresh = async () => {
    const file = require.resolve('../src/java/workbench-model'), own = require.cache[file]; delete require.cache[file];
    try { return (await require(file).collectProjects({ request: s.java.requestWorkspaceCommand, folders: s.vscode.workspace.workspaceFolders })).projects; } finally { require.cache[file] = own; }
  };
  return { ...f, s, api, told, engine, at, asked, packages, fresh, say, fire: (name, file) => fire(name, uriOf(file)), fireDocument: fire };
}

test('a refresh that finds nothing new reads no file and tells nothing', async t => {
  const { root, api, told, at } = opened(t); for (let n = 0; n < 12; n++) fs.writeFileSync(at(`Part${n}.java`), `package demo;\n\nclass Part${n} {}\n`);
  const read = readsOf(t, root), first = await api.refresh();
  assert.equal(told.length, 1); assert.deepEqual([...read].sort(), ['Main.java', ...Array.from({ length: 12 }, (_, n) => `Part${n}.java`), 'pom.xml'].sort());
  read.length = 0; for (let n = 0; n < 5; n++) assert.deepEqual(await api.refresh(), first);
  assert.deepEqual(read, []); assert.equal(told.length, 1);
  // What somebody does with the answer changes nothing for the next one.
  first.projects[0].sourceRoots[0].packages[0].files[0].name = 'Mine.java'; first.projects[0].libraries.length = 0;
  assert.notDeepEqual(api.getSnapshot().projects, first.projects); assert.deepEqual(await api.refresh(), api.getSnapshot()); assert.equal(told.length, 1);
});

test('who refreshes at every change that is told comes to rest', async t => {
  const { api, asked } = opened(t), answers = []; let refreshes = 0;
  api.onDidChange(() => { if (refreshes++ < 50) answers.push(api.refresh()); });
  await api.refresh(); await wait(400); await Promise.all(answers);
  assert.equal(refreshes, 1); assert.equal(asked('java.project.getSettings'), 2);
});

test('a file that was added, changed, renamed or removed is seen at the next refresh, and only what changed is read', async t => {
  const { root, api, told, at, packages, fresh } = opened(t), read = readsOf(t, root); await api.refresh();
  const step = async (change, expected, files) => {
    change(); read.length = 0; const before = told.length, { projects } = await api.refresh(), own = [...read];
    assert.deepEqual(packages(projects), expected); assert.equal(told.length, before + 1); assert.deepEqual(own, files); assert.deepEqual(projects, await fresh());
  };
  await step(() => fs.writeFileSync(at('More.java'), 'package demo; class More {}'), { demo: ['Main.java', 'More.java'] }, ['More.java']);
  await step(() => fs.writeFileSync(at('More.java'), 'package else; class More {}'), { demo: ['Main.java'], else: ['More.java'] }, ['More.java']);
  // The same length, and the time of the last change put back: the file is another one all the same.
  await step(() => { const { atime, mtime } = fs.statSync(at('More.java')); fs.writeFileSync(at('More.java'), 'package demo; class More {}'); fs.utimesSync(at('More.java'), atime, mtime); }, { demo: ['Main.java', 'More.java'] }, ['More.java']);
  await step(() => rename(at('More.java'), at('Less.java')), { demo: ['Less.java', 'Main.java'] }, ['Less.java']);
  await step(() => { fs.mkdirSync(at('..', 'moved')); rename(at('Less.java'), at('..', 'moved', 'Less.java')); }, { demo: ['Less.java', 'Main.java'] }, ['Less.java']);
  await step(() => fs.rmSync(at('..', 'moved'), { recursive: true }), { demo: ['Main.java'] }, []);
  await step(() => fs.writeFileSync(at('Open.java'), 'package demo; class Open { String text = "no end; }'), { demo: ['Main.java'], '(unresolved package)': ['Open.java'] }, ['Open.java']);
  await step(() => fs.writeFileSync(at('Note.kt'), 'package notes\n\nclass Note'), { demo: ['Main.java'], notes: ['Note.kt'], '(unresolved package)': ['Open.java'] }, ['Note.kt']);
  await step(() => fs.writeFileSync(path.join(root, 'pom.xml'), `<project><modelVersion>4.0.0</modelVersion><!-- ${'more '.repeat(5000)}--></project>`), { demo: ['Main.java'], notes: ['Note.kt'], '(unresolved package)': ['Open.java'] }, ['pom.xml']);
  assert.equal(api.getSnapshot().projects[0].buildFingerprint, M.buildFingerprint(root));
});

test('a file that is written again right after it was read is read again, also when both times are the same', async t => {
  const { api, at, packages } = opened(t), { stat, readFile } = fs.promises; let again, written; t.after(() => Object.assign(fs.promises, { stat, readFile }));
  // Some clocks tick only every 16 ms, and the times of files with them. The disk's own time may be a tick behind already, so the one of the writing counts.
  const isQuick = file => path.basename(String(file)) === 'Quick.java', write = text => { fs.writeFileSync(at('Quick.java'), text); written = Math.floor(Date.now() / 16) * 16; };
  fs.promises.stat = async file => { const found = await stat(file); if (isQuick(file)) Object.assign(found, { mtimeMs: written, ctimeMs: written }); return found; };
  fs.promises.readFile = async (file, ...rest) => { const text = await readFile(file, ...rest); if (isQuick(file) && again) { write(again); again = undefined; } return text; };
  for (let n = 0; n < 8; n++) {
    write(`package a${n}; class Quick {}`); again = `package b${n}; class Quick {}`; await api.refresh();
    assert.deepEqual(packages((await api.refresh()).projects), { [`b${n}`]: ['Quick.java'], demo: ['Main.java'] });
  }
});

test('a file that seems to be written a little later than now is kept like any other', async t => {
  const { s, at } = opened(t), { stat } = fs.promises, folders = s.vscode.workspace.workspaceFolders; t.after(() => { fs.promises.stat = stat; });
  // The time of a file has parts of a millisecond, the one of now has none.
  let written; fs.promises.stat = async file => { const found = await stat(file); if (path.basename(String(file)) === 'Main.java') { written ??= Date.now() + 0.4; Object.assign(found, { mtimeMs: written, ctimeMs: written }); } return found; };
  await M.collectProjects({ request: s.java.requestWorkspaceCommand, folders }); assert.equal(await M.packageMoved(at('Main.java')), false);
});

test('a file that was just written is kept also where a timer is over to the millisecond', async t => {
  // The clock and the timers of a computer that is never late: after 20 ms such a file is 19.6 ms old.
  const { s, at } = opened(t), { stat } = fs.promises, folders = s.vscode.workspace.workspaceFolders, { now } = Date, timer = global.setTimeout; let clock = now.call(Date), written;
  t.after(() => { fs.promises.stat = stat; Date.now = now; global.setTimeout = timer; });
  fs.promises.stat = async file => { const found = await stat(file); if (path.basename(String(file)) === 'Main.java') { written ??= clock + 0.4; Object.assign(found, { mtimeMs: written, ctimeMs: written }); } return found; };
  Date.now = () => clock; global.setTimeout = (run, time, ...rest) => { const due = clock + time; return timer(() => { clock = Math.max(clock, due); run(...rest); }, 0); };
  await M.collectProjects({ request: s.java.requestWorkspaceCommand, folders }); assert.equal(await M.packageMoved(at('Main.java')), false);
});

test('the window runs on while the sources of a project are read', async t => {
  const { api, at } = opened(t); for (let n = 0; n < 400; n++) { fs.mkdirSync(at(`p${n % 20}`), { recursive: true }); fs.writeFileSync(at(`p${n % 20}`, `Part${n}.java`), `package demo.p${n % 20};\n\nclass Part${n} {\n${'  int value() { return 1; }\n'.repeat(40)}}\n`); }
  // Every turn is a moment in which the window can answer something else.
  let turns = 0, isOver = false; const own = {}; for (const name of ['opendirSync', 'readdirSync', 'readFileSync']) { own[name] = fs[name]; fs[name] = function (file, ...rest) { if (/[\\/]demo(?:[\\/]|$)/.test(String(file))) assert.fail(`${name} holds the window`); return own[name].call(this, file, ...rest); }; }
  t.after(() => { isOver = true; Object.assign(fs, own); }); (function turn() { turns++; if (!isOver) setImmediate(turn); })();
  const { sourceFiles } = await api.refresh(); isOver = true;
  assert.equal(sourceFiles, 401); assert.ok(turns > 50, `${turns} turns`);
});

test('another engine, or one that has read everything now, is told although the projects are the same', async t => {
  const { s, api, told, engine } = opened(t); let pid = 7; s.java.engineProcess = () => ({ pid });
  engine.ready = false; await api.refresh(); await api.refresh(); assert.equal(told.length, 1);
  engine.ready = true; await api.refresh(); await api.refresh(); assert.equal(told.length, 2);
  pid = 8; await api.refresh(); await api.refresh(); assert.equal(told.length, 3);
});

test('a build that was read anew is told once, also when the projects are the same', async t => {
  const { s, api, uri, told } = opened(t), resync = () => api.resyncProject({ projectUri: uri, allowProjectExecution: true }); await api.refresh(); assert.equal(told.length, 1);
  // A library of the tests only: the engine knows it now, and the projects don't show it.
  await resync(); assert.equal(told.length, 2); await api.refresh(); assert.equal(told.length, 2);
  // It is told as well when another reading began later and was faster.
  const base = s.java.requestWorkspaceCommand; let release, reached; const held = new Promise(resolve => { release = resolve; }), isHeld = new Promise(resolve => { reached = resolve; }); let count = 0;
  s.java.requestWorkspaceCommand = async (name, args) => { if (name === 'java.project.getAll' && args.length && !count++) { reached(); await held; } return base(name, args); };
  const slow = resync(); await isHeld; await api.refresh(); assert.equal(told.length, 2); release(); await slow; assert.equal(told.length, 3);
});

test('a finished import leads to exactly one more reading, and it is told also when the projects are the same', async t => {
  const { api, uri, told, asked, say } = opened(t), read = () => asked('java.project.getSettings'); await api.refresh();
  // The engine is quiet and the project unchanged: nothing is read.
  await wait(1500); assert.deepEqual([read(), told.length], [1, 1]);
  // The command is answered before the engine has begun, and what is read then can still be the old projects.
  await api.resyncProject({ projectUri: uri, allowProjectExecution: true }); assert.deepEqual([read(), told.length], [2, 2]);
  for (let n = 0; n < 3; n++) { say('changed'); await wait(500); } await wait(1000); assert.deepEqual([read(), told.length], [2, 2], 'the import goes on');
  say('done'); await until(() => told.length === 3); assert.equal(read(), 3);
  await wait(2500); assert.deepEqual([read(), told.length], [3, 3]);
});

test('who asks after the engine has said something new gets a reading that began afterwards', async t => {
  const { s, api, asked, say, told } = opened(t), base = s.java.requestWorkspaceCommand; let release, reached, count = 0; const held = new Promise(resolve => { release = resolve; }), isHeld = new Promise(resolve => { reached = resolve; });
  // The list of projects is on its way, and nothing of the disk is read yet.
  s.java.requestWorkspaceCommand = async (name, args) => { const answer = await base(name, args); if (name === 'java.project.getAll' && !count++) { reached(); await held; } return answer; };
  const first = api.refresh(); await isHeld; say('changed'); const second = api.refresh(); release(); await Promise.all([first, second]);
  assert.equal(asked('java.project.getSettings'), 2); assert.equal(told.length, 2, 'the second is told, though the projects are the same');
});

test('a reading that somebody else gives up or that fails takes nothing from the others', async t => {
  const { s, api, at, packages, told, fire } = opened(t), base = s.java.requestWorkspaceCommand; await api.refresh(); let end;
  // The second list of projects is asked for when the sources have been read.
  s.java.requestWorkspaceCommand = async (name, args) => { if (name === 'java.project.getAll' && args.length && end) { const run = end; end = undefined; run(); } return base(name, args); };
  let n = 0; const token = () => ({ isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  // The client of the engine refuses a request that is cancelled.
  const cancel = cancellation => { cancellation.isCancellationRequested = true; throw Error('Request cancelled.'); };
  for (const fails of [cancel, () => { throw Error('The engine ended.'); }]) {
    // The file was read with its new package, and the view still has the old one.
    fs.writeFileSync(at('Main.java'), `package moved${++n}; class Main {}`); const cancellation = token(), before = told.length; end = () => fails(cancellation);
    await assert.rejects(api.refresh({ cancellation })); assert.equal(packages()[`moved${n}`], undefined); assert.equal(told.length, before);
    fire('changed', at('Main.java')); await until(() => packages()[`moved${n}`]); assert.deepEqual(packages(), { [`moved${n}`]: ['Main.java'] });
  }
  // Two share a reading, and the one who asked first gives up.
  const mine = token(), next = token(); let late; end = () => cancel(mine);
  const given = api.refresh({ cancellation: mine }), shared = api.refresh();
  await assert.rejects(given, /cancelled/u); assert.deepEqual(packages((await shared).projects), { moved2: ['Main.java'] });
  // The same with two who wait for the next one.
  end = () => { late = [api.refresh({ cancellation: next }), api.refresh()]; next.isCancellationRequested = true; };
  await api.refresh(); await assert.rejects(late[0], /cancelled/u); assert.deepEqual(packages((await late[1]).projects), { moved2: ['Main.java'] });
});

test('a package that is taken back while somebody else has the projects read is seen', async t => {
  const { s, api, at, packages, fire } = opened(t), base = s.java.requestWorkspaceCommand, { promise: held, resolve: release } = Promise.withResolvers(), { promise: isHeld, resolve: reached } = Promise.withResolvers(); await api.refresh(); let count = 0;
  // The second list of projects is asked for when the sources have been read.
  s.java.requestWorkspaceCommand = async (name, args) => { if (name === 'java.project.getAll' && args.length && !count++) { reached(); await held; } return base(name, args); };
  fs.writeFileSync(at('Main.java'), 'package moved; class Main {}'); const reading = api.refresh(); await isHeld;
  // The view still shows the package that the file is in again, but the reading brings the other one.
  fs.writeFileSync(at('Main.java'), 'package demo; class Main {}'); fire('changed', at('Main.java')); await wait(100); release();
  assert.deepEqual(packages((await reading).projects), { moved: ['Main.java'] }); await until(() => packages().demo); assert.deepEqual(packages(), { demo: ['Main.java'] });
});

test('a folder that is opened through a link is followed like any other', async t => {
  const { api, root, parent, asked, packages, fire, s } = opened(t, { before: (host, f) => {
    const link = path.join(f.parent, 'link'); fs.symlinkSync(f.root, link, 'junction'); t.after(() => fs.rmSync(link, { recursive: true, force: true }));
    host.vscode.workspace.workspaceFolders = [{ uri: uriOf(link), name: 'link' }];
  } }), seen = path.join(parent, 'link', 'src', 'main', 'java', 'demo', 'Main.java'), read = () => asked('java.project.getSettings'); await api.refresh();
  fs.writeFileSync(seen, 'package demo; public class Main { int more; }'); fire('changed', seen); await wait(1500); assert.equal(read(), 1, 'the same package');
  s.vscode.workspace.textDocuments = [{ uri: uriOf(seen), isDirty: true, isClosed: false, getText: () => 'package typed; class Main {}' }]; assert.deepEqual(packages((await api.refresh()).projects), { typed: ['Main.java'] });
  s.vscode.workspace.textDocuments = []; await api.refresh(); assert.deepEqual(packages(), { demo: ['Main.java'] });
  fs.writeFileSync(seen, 'package other; public class Main {}'); fire('changed', seen); await until(() => packages().other);
  const added = path.join(path.dirname(seen), 'org.new'); fs.mkdirSync(added); fs.writeFileSync(path.join(added, 'Added.java'), 'package other; class Added {}'); fire('new', added); await until(() => packages().other.length === 2);
  assert.ok(root !== path.join(parent, 'link'));
});

test('who asks while the files are read gets a reading that began afterwards, and who asks before shares it', async t => {
  const { s, api, at, asked, packages } = opened(t), base = s.java.requestWorkspaceCommand; let late;
  // The second list of projects is asked for when the sources have been read.
  s.java.requestWorkspaceCommand = async (name, args) => {
    if (name === 'java.project.getAll' && args.length && !late) { fs.writeFileSync(at('Late.java'), 'package demo; class Late {}'); late = [api.refresh(), api.refresh()]; }
    return base(name, args);
  };
  const [first, same] = await Promise.all([api.refresh(), api.refresh()]);
  assert.deepEqual(packages(first.projects), { demo: ['Main.java'] }); assert.deepEqual(same, first);
  for (const answer of await Promise.all(late)) assert.deepEqual(packages(answer.projects), { demo: ['Late.java', 'Main.java'] });
  assert.equal(asked('java.project.getSettings'), 2); assert.deepEqual(packages(), { demo: ['Late.java', 'Main.java'] });
});

test('a reading that began earlier and ends later takes nothing back', async t => {
  const { s, api, uri, at, packages } = opened(t), base = s.java.requestWorkspaceCommand; let release, reached; const held = new Promise(resolve => { release = resolve; }), isHeld = new Promise(resolve => { reached = resolve; }); let count = 0;
  s.java.requestWorkspaceCommand = async (name, args) => { if (name === 'java.project.getAll' && args.length && !count++) { reached(); await held; } return base(name, args); };
  const slow = api.refresh(); await isHeld; fs.writeFileSync(at('Later.java'), 'package demo; class Later {}');
  await api.resyncProject({ projectUri: uri, allowProjectExecution: true }); assert.deepEqual(packages(), { demo: ['Later.java', 'Main.java'] });
  release(); assert.deepEqual(packages((await slow).projects), { demo: ['Later.java', 'Main.java'] }); assert.deepEqual(packages(), { demo: ['Later.java', 'Main.java'] });
});

test('the text of a changed document counts, and the file again once the change is taken back', async t => {
  const { s, api, at, packages, fireDocument } = opened(t); await api.refresh(); let text = 'package typed; class Main {}';
  const document = { uri: uriOf(at('Main.java')), isDirty: true, isClosed: false, getText: () => text }; s.vscode.workspace.textDocuments = [document];
  assert.deepEqual(packages((await api.refresh()).projects), { typed: ['Main.java'] });
  text = 'package typed.on; class Main {}'; assert.deepEqual(packages((await api.refresh()).projects), { 'typed.on': ['Main.java'] });
  text = fs.readFileSync(at('Main.java'), 'utf8'); document.isDirty = false; fireDocument('edit', { document, contentChanges: [] });
  await until(() => packages().demo); assert.deepEqual(packages(), { demo: ['Main.java'] });
});

test('who types on and saves now and then does not have the projects read each time', async t => {
  const { s, api, at, asked, packages, fire, fireDocument } = opened(t); await api.refresh(); let text = 'package demo; class Main { int a; }';
  const document = { uri: uriOf(at('Main.java')), isDirty: false, isClosed: false, getText: () => text }; s.vscode.workspace.textDocuments = [document];
  const type = next => { text = next; document.isDirty = true; fireDocument('edit', { document, contentChanges: [{ text: next }] }); }, save = () => { fs.writeFileSync(at('Main.java'), text); document.isDirty = false; fireDocument('edit', { document, contentChanges: [] }); fire('changed', at('Main.java')); };
  // The projects were read while the file had a change that was not saved.
  type('package demo; class Main { int ab; }'); await api.refresh(); const before = asked('java.project.getSettings');
  for (let n = 0; n < 4; n++) { save(); await wait(100); type(`package demo; class Main { int abc${n}; }`); await wait(350); } await wait(1200); assert.equal(asked('java.project.getSettings'), before);
  // Another package than the one that was read still counts, saved or closed without a save.
  await api.refresh(); type('package typed; class Main {}'); save(); await until(() => packages().typed); assert.deepEqual(packages(), { typed: ['Main.java'] });
  type('package left; class Main {}'); await api.refresh(); assert.deepEqual(packages(), { left: ['Main.java'] }); document.isClosed = true; s.vscode.workspace.textDocuments = []; fireDocument('close', document); await until(() => packages().typed); assert.deepEqual(packages(), { typed: ['Main.java'] });
});

test('the model of the window follows the disk, and typing starts no reading', async t => {
  const { s, api, told, at, asked, packages, fire, fireDocument } = opened(t); await api.refresh();
  const document = { uri: uriOf(at('Main.java')), isDirty: true, isClosed: false, getText: () => 'package demo; class Main { int typed; }' }; s.vscode.workspace.textDocuments = [document];
  for (let n = 0; n < 60; n++) fireDocument('edit', { document, contentChanges: [{ text: 'a' }] });
  await wait(1200); assert.equal(asked('java.project.getSettings'), 1); assert.equal(told.length, 1); s.vscode.workspace.textDocuments = [];
  fs.writeFileSync(at('Other.java'), 'package demo; class Other {}'); fire('new', at('Other.java'));
  await until(() => told.length === 2); assert.deepEqual(packages(), { demo: ['Main.java', 'Other.java'] }); assert.equal(asked('java.project.getSettings'), 2);
});

test('which events of the disk have the projects read again', async t => {
  const { root, s, engine, at, fire: tell } = opened(t); await M.collectProjects({ request: s.java.requestWorkspaceCommand, folders: s.vscode.workspace.workspaceFolders });
  let readings = 0, known = [{ root, sourceRoots: [{ path: path.join(root, 'src', 'main', 'java') }] }];
  const renewal = createModelRenewal(s.vscode, { projects: () => known, canRead: () => engine.state === 'running', read: async () => { readings++; }, packageIn: M.packageIn, packageMoved: M.packageMoved, fileKey: M.fileKey, quiet: 30, longest: 200, later: 150 }); t.after(() => renewal.dispose());
  const step = async (expected, what, ...events) => {
    const before = readings; for (const [name, file] of events) tell(name, file);
    if (expected) await until(() => readings - before >= expected); await wait(200); assert.equal(readings - before, expected, what);
  };
  const inRoot = (...names) => path.join(root, ...names), saved = text => { fs.writeFileSync(at('Main.java'), text); return ['changed', at('Main.java')]; };
  await step(1, 'many files', ...Array.from({ length: 40 }, (_, n) => ['new', at(`Made${n}.java`)]));
  await step(1, 'a folder of sources', ['gone', inRoot('src', 'main', 'java', 'org.old')]);
  await step(1, 'the folder around them', ['gone', inRoot('src')]);
  await step(1, 'a build file', ['changed', inRoot('pom.xml')]);
  await step(2, 'a module file, which the engine takes in later', ['changed', inRoot('shop.iml')]);
  await step(2, 'a file that the engine reads itself', ['changed', inRoot('.classpath')]);
  await step(0, 'a saved file of the same package', saved('package demo; public class Main { int more; }'));
  await step(1, 'a saved file of another package', saved('package other; public class Main { int more; }'));
  await step(0, 'a file beside the sources', ['changed', inRoot('notes', 'Loose.java')]);
  await step(0, 'other files', ['new', inRoot('target', 'classes', 'Main.class')], ['new', inRoot('.git', 'index')], ['changed', inRoot('readme.md')], ['new', path.join(root, '..', 'elsewhere')]);
  engine.state = 'stopped'; await step(0, 'no engine', ['new', at('Made.java')]);
  engine.state = 'running'; await step(1, 'what is owed is read when the next file is saved', saved('package other; public class Main { int most; }'));
  await step(0, 'and only once', saved('package other; public class Main { int last; }'));
  // A build that goes on writing doesn't put it off for ever.
  const before = readings; for (const end = Date.now() + 1000; Date.now() < end;) { tell('new', at('Made.java')); await wait(5); } assert.ok(readings > before, 'while files keep coming');
  await wait(200); known = []; await step(2, 'the first file of a folder without projects', ['new', at('First.java')]);
  renewal.dispose(); await step(0, 'after the end', ['new', at('Made.java')]);
});

test('a project that stands in a folder with the name of a passed one is followed like any other', async t => {
  const { s, parent, fire: tell } = opened(t), root = path.join(parent, '.gradle', 'node_modules', 'shop'), sources = path.join(root, 'src', 'main', 'java'); let readings = 0;
  s.vscode.workspace.workspaceFolders = [{ uri: uriOf(root), name: 'shop' }];
  const renewal = createModelRenewal(s.vscode, { projects: () => [{ root, sourceRoots: [{ path: sources }] }], canRead: () => true, read: async () => { readings++; }, packageIn: M.packageIn, packageMoved: M.packageMoved, fileKey: M.fileKey, quiet: 30, longest: 200, later: 150 }); t.after(() => renewal.dispose());
  tell('new', path.join(sources, 'shop', 'New.java')); await until(() => readings === 1); tell('changed', path.join(root, 'pom.xml')); await until(() => readings === 2);
  for (const name of ['.gradle', '.git', '.settings', 'node_modules']) tell('new', path.join(root, name, 'New.java')); await wait(200); assert.equal(readings, 2);
});

// Of a folder that comes back only the folder is told. By then no project has to do with it, and its name may look like that of a file.
test('a project that went with its folder is there again when the folder comes back', async t => {
  for (const [names, isAlone] of [[['com.example.core'], false], [['core', 'tool'], true]]) {
    const f = opened(t), { api, s, root, parent, fire } = f, modules = names.map(name => path.join(root, name)), uris = modules.map(module => pathToFileURL(module).href), engine = s.java.requestWorkspaceCommand;
    for (const module of modules) { fs.mkdirSync(path.join(module, 'src', 'main', 'java', 'core'), { recursive: true }); fs.writeFileSync(path.join(module, 'src', 'main', 'java', 'core', 'Core.java'), 'package core; class Core {}'); }
    s.java.requestWorkspaceCommand = async (command, args) => {
      if (command === 'java.project.getAll') return isAlone ? uris : [f.uri, ...uris];
      const answer = await engine(command, args), module = modules[uris.indexOf(args[0])];
      return command === 'java.project.getSettings' && module ? { ...answer, 'org.eclipse.jdt.ls.core.sourcePaths': [path.join(module, 'src', 'main', 'java')], 'org.eclipse.jdt.ls.core.outputPath': path.join(module, 'target', 'classes') } : answer;
    };
    const shown = () => api.getSnapshot().projects.map(project => path.basename(project.root)).join(), away = path.join(parent, 'away'); await api.refresh(); const all = shown(); assert.ok(all.includes(names[0]));
    rename(modules[0], away); fire('gone', modules[0]); await until(() => !shown().includes(names[0]));
    rename(away, modules[0]); fire('new', modules[0]); await until(() => shown() === all); api.dispose();
  }
});

test('a project that comes back while the projects are about to be read is waited for all the same', async t => {
  const { s, root, fire } = opened(t), project = name => { const own = path.join(root, name); return { root: own, sourceRoots: [{ path: path.join(own, 'src', 'main', 'java') }] }; }, shop = project('.'), core = project('core'); let known = [shop, core], isThere = false, asked = 0;
  const renewal = createModelRenewal(s.vscode, { projects: () => { asked++; return known; }, canRead: () => true, read: async () => { known = isThere ? [shop, core] : [shop]; }, packageIn: M.packageIn, packageMoved: M.packageMoved, fileKey: M.fileKey, quiet: 30, longest: 200, later: 300 }); t.after(() => renewal.dispose());
  fire('gone', core.root); await until(() => known.length === 1);
  // A move in the app is told as a folder that went and one that came. The engine takes the module in after the next reading and says nothing.
  fire('gone', path.join(root, 'backup')); fire('new', core.root); await wait(150); isThere = true; assert.equal(known.length, 1); await until(() => known.length === 2);
  // What a build writes is no news, and there is much of it.
  await wait(50); asked = 0; for (const what of ['new', 'gone', 'changed']) for (let n = 0; n < 50; n++) fire(what, path.join(core.root, 'target', 'classes', `Part${n}.class`)); assert.equal(asked, 0);
});

// The engine drops a Maven module with its folder. An import passes over a pom.xml that stands in a project which it has, so it finds the
// module only when it has let go of all projects around it.
test('a Maven module whose folder went is imported again when the folder comes back', async t => {
  const f = opened(t), { api, s, root, parent, fire } = f, group = path.join(root, 'group'), module = path.join(group, 'core'), all = [root, group, module], answer = s.java.requestWorkspaceCommand, away = path.join(parent, 'away');
  for (const folder of [group, module]) { fs.mkdirSync(path.join(folder, 'src', 'main', 'java', 'part'), { recursive: true }); fs.writeFileSync(path.join(folder, 'src', 'main', 'java', 'part', 'Part.java'), 'package part; class Part {}'); fs.writeFileSync(path.join(folder, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion></project>'); }
  let known = [...all]; const file = value => require('node:url').fileURLToPath(value), imports = () => s.requests.filter(item => item.name === 'java.project.changeImportedProjects').map(item => item.args.map(list => list.map(value => path.relative(root, file(value)).replaceAll('\\', '/'))));
  s.java.requestWorkspaceCommand = async (command, args) => {
    const given = await answer(command, args); known = known.filter(folder => fs.existsSync(folder));
    if (command === 'java.project.getAll') return known.map(folder => pathToFileURL(folder).href);
    if (command === 'java.project.changeImportedProjects') {
      const [taken, , dropped] = args.map(list => list.map(file)); known = known.filter(folder => !dropped.includes(folder));
      for (const pom of taken) if (!known.some(folder => M.inside(folder, pom))) known.push(...all.filter(folder => M.inside(path.dirname(pom), folder) && fs.existsSync(folder) && !known.includes(folder)));
      setTimeout(() => f.say('done'), 50); return null;
    }
    const own = all.find(folder => pathToFileURL(folder).href === args[0]) ?? root;
    return command === 'java.project.getSettings' ? { ...given, 'org.eclipse.jdt.ls.core.sourcePaths': [path.join(own, 'src', 'main', 'java')], 'org.eclipse.jdt.ls.core.outputPath': path.join(own, 'target', 'classes'), 'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature', 'org.eclipse.m2e.core.maven2Nature'] } : given;
  };
  const shown = () => api.getSnapshot().projects.map(project => path.basename(project.root)).sort().join(); await api.refresh(); assert.equal(shown(), 'core,group,workspace');
  rename(module, away); fire('gone', module); await until(() => shown() === 'group,workspace');
  rename(away, module); fire('new', module); await until(() => shown() === 'core,group,workspace'); assert.deepEqual(imports(), [[['pom.xml'], [], ['', 'group']]]);
  // There and back before the projects were read once: only then the engine lets go of it.
  fire('gone', module); fire('new', module); known = [root, group]; await until(() => imports().length === 2); await until(() => shown() === 'core,group,workspace');
  // Once for each return, and not for a project that was never away.
  fire('new', path.join(root, 'src', 'main', 'java', 'more')); await wait(1300); assert.equal(imports().length, 2);
  // A project of its own, with nothing around it, comes by its own pom.xml.
  known = [module]; f.say('changed'); await until(() => shown() === 'core'); rename(module, away); fire('gone', module); await until(() => shown() === '');
  rename(away, module); fire('new', module); await until(() => shown() === 'core'); assert.deepEqual(imports().at(-1), [['group/core/pom.xml'], [], []]); api.dispose();
});

test('a returned project is asked for later when the engine cannot be asked now, and once', async t => {
  const { s, root, fire } = opened(t), core = path.join(root, 'core'), one = folder => ({ root: folder, sourceRoots: [] }), asks = []; let known = [one(root), one(core)], isFree = false;
  const renewal = createModelRenewal(s.vscode, { projects: () => known, canRead: () => true, read: async () => {}, bringBack: async roots => { asks.push(roots); return isFree ? roots : undefined; }, packageIn: M.packageIn, packageMoved: M.packageMoved, fileKey: M.fileKey, quiet: 20, longest: 100, later: 100 }); t.after(() => renewal.dispose());
  known = [one(root)]; fire('gone', core); fire('new', core); await wait(300); assert.deepEqual(asks, [], 'nothing had been read with it yet');
  known = [one(root), one(core)]; fire('gone', core); await wait(60); known = [one(root)]; fire('new', core); await until(() => asks.length > 1); assert.deepEqual(asks[0], [core]);
  isFree = true; const before = asks.length; await until(() => asks.length > before); await wait(400); assert.equal(asks.length, before + 1);
  // While an import runs its end is waited for.
  known = [one(root), one(core)]; fire('gone', core); await wait(60); known = [one(root)]; renewal.importStarts(); fire('new', core); await wait(300); assert.equal(asks.length, before + 1); renewal.engineSays('done'); await until(() => asks.length === before + 2);
});

/** A renewal with short times whose engine answers as a test says. */
function renewalOf(t, read, options) {
  const { s, root, fire } = opened(t), known = [{ root, sourceRoots: [{ path: path.join(root, 'src', 'main', 'java') }] }], count = { readings: 0 };
  const renewal = createModelRenewal(s.vscode, { projects: () => known, canRead: () => true, read: async () => { count.readings++; return read?.(renewal); }, packageIn: M.packageIn, packageMoved: M.packageMoved, fileKey: M.fileKey, quiet: 20, longest: 200, later: 600, ...options }); t.after(() => renewal.dispose());
  return { renewal, count, fire: file => fire('changed', path.join(root, file)) };
}

test('the second reading after a changed module file waits for the engine, and for a while only if it says nothing', async t => {
  const { renewal, count, fire } = renewalOf(t);
  for (const file of ['shop.iml', '.classpath', '.project']) {
    count.readings = 0; fire(file); await until(() => count.readings === 1); await wait(200); assert.equal(count.readings, 1, file);
    renewal.engineSays('changed'); await wait(300); assert.equal(count.readings, 2, file); await wait(600); assert.equal(count.readings, 2, file);
    // Nothing of this reaches the classpath, so the engine has nothing to say.
    count.readings = 0; fire(file); await until(() => count.readings === 2); await wait(700); assert.equal(count.readings, 2, file);
  }
});

test('an engine that would say something at every reading is followed later and later', async t => {
  for (const word of ['changed', 'done']) {
    const { renewal, count } = renewalOf(t, given => given.engineSays(word)); renewal.engineSays(word); await wait(1500);
    assert.ok(count.readings >= 2 && count.readings <= 8, `${count.readings} readings after '${word}'`);
  }
});

test('projects that the engine is too busy to give are asked for again, but not for ever', async t => {
  const failing = message => () => { throw Error(message); }, options = { isBusy: error => error.message === 'busy', retries: [30, 60] };
  const busy = renewalOf(t, failing('busy'), options); busy.renewal.soon(); await wait(700); assert.equal(busy.count.readings, 3);
  const other = renewalOf(t, failing('other'), options); other.renewal.soon(); await wait(300); assert.equal(other.count.readings, 1);
  let left = 1; const once = renewalOf(t, () => { if (left--) throw Error('busy'); }, options); once.renewal.soon(); await wait(400); assert.equal(once.count.readings, 2);
});

test('the package of a file is read past comments and texts of any length', () => {
  const long = 'x; '.repeat(3000), cases = [
    ['java', `/* package no; */ // package no;\npackage a.b; class X {}`, 'a.b'], ['java', `package a /* ${long} */ . // ${long}\n b ; class X {}`, 'a.b'], ['java', `/* ${long} */\n@Note("package no;")\npackage a.b;`, 'a.b'],
    ['java', `class X { String text = "package no;"; }`, ''], ['java', `package a.b; class X { String text = "a \\" package"; char mark = '"'; }`, 'a.b'], ['java', `package a.b; class X { String text = """\n a "quoted" \\""" text """; }`, 'a.b'],
    ['java', `package a.b; class X { String text = "no end; }`, null], ['java', 'package a.b; class X {} /* no end', null], ['java', 'package a.b; class X { char mark = \'\\u0041\'; }', null], ['java', 'package a.b', null], ['java', 'package a..b;', null], ['java', 'packages a.b;', ''],
    ['kotlin', `package a.b\n\nimport c.d\n${long}`, 'a.b'], ['kotlin', 'package a.b', 'a.b'], ['kotlin', 'package a.\nb', null], ['groovy', `package a.b /* ${long}\n */ ; class X {}`, 'a.b']];
  for (const [language, text, expected] of cases) assert.equal(M.packageName(text, language), expected, text.slice(0, 80));
});
