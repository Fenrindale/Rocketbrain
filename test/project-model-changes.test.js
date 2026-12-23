'use strict';

// Who goes by the model of the Java projects hears of a build that the engine has taken in, also when the projects are the same afterwards
// (src/project-model-changes.js), and of nothing else that leaves them as they were. The workbench and the marks are the real ones.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { Position, Range, fakeDocument } = require('./helpers/fake-document');
const { fakeVscode, fixture } = require('./java-workbench-fixture');
const { SET, START, registerInheritanceMarks } = require('../src/java/inheritance-marks-vscode');
const { registerJavaWorkbench } = require('../src/java/workbench');
const { engineOf, modulesInView, onDidChangeModel } = require('../src/project-model-changes');

const LIBRARY = 'C:/lib/check.jar', CHECK = 'jdt://contents/check.jar/check/Check.class', SOURCE = `package demo;

class Main implements Check {
    public void check() {
    }
}
`;
async function until(happened, time = 15_000) { for (const end = Date.now() + time; !happened(); await wait(10)) if (Date.now() > end) throw Error('It did not happen.'); }

/** A project of Maven in a window, and an engine that has a library of the tests once it has read the build with it. */
async function opened(t) {
  const f = fixture(t), s = fakeVscode(f), { vscode, java } = s, base = java.requestWorkspaceCommand, saying = [], events = {}, on = name => run => { (events[name] ??= []).push(run); return { dispose() {} }; };
  let hasLibrary = false;
  java.getState = () => ({ state: 'running', ready: true, javaHome: f.javaHome }); java.engineProcess = () => ({ pid: 7 });
  java.onDidChangeProjects = listener => { saying.push(listener); return { dispose() {} }; };
  java.requestWorkspaceCommand = async (name, args) => {
    const found = await base(name, args);
    return hasLibrary && name === 'java.project.getClasspaths' && args[1].scope === 'test' ? { ...found, classpaths: [...found.classpaths, LIBRARY] } : found;
  };
  const uriOf = file => ({ scheme: 'file', authority: '', fsPath: file, toString: () => pathToFileURL(file).href });
  Object.assign(vscode.workspace, { createFileSystemWatcher: () => ({ onDidCreate: on('new'), onDidChange: on('changed'), onDidDelete: on('gone'), dispose() {} }) });
  const workbench = registerJavaWorkbench(s.context, vscode, java, s.output, { runner: s.runner }); t.after(() => workbench.dispose());
  java.workbench = workbench; await workbench.refresh();
  return { ...f, s, vscode, java, workbench, say: what => { for (const listener of saying) listener(what); }, learn: () => { hasLibrary = true; }, knows: () => hasLibrary,
    save: file => { for (const run of events.changed ?? []) run(uriOf(file)); }, reads: () => s.requests.filter(({ name }) => name === 'java.project.getSettings').length };
}
/** The three ways to listen that src/extension.js, src/java/documentation-lookup-vscode.js and src/java/testing-vscode.js have. */
function listening({ java, workbench }) {
  const told = { all: 0, view: 0, tests: 0 };
  onDidChangeModel(workbench, projects => [engineOf(java), projects], () => told.all++);
  onDidChangeModel(workbench, projects => [engineOf(java), modulesInView(projects)], () => told.view++);
  onDidChangeModel(workbench, modulesInView, () => told.tests++);
  return told;
}

test('a build file that is saved, taken in by the engine and reloaded is told each time, also when the projects do not show it', async t => {
  const f = await opened(t), { root, uri, workbench, save, say, learn, reads } = f, told = listening(f), projects = () => workbench.getSnapshot().projects, count = () => Object.values(told);
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion><dependencies><dependency><artifactId>check</artifactId><scope>test</scope></dependency></dependencies></project>');
  save(path.join(root, 'pom.xml')); await until(() => told.all === 1); assert.deepEqual(count(), [1, 1, 1]);
  // The engine takes the library in by itself and says only that there is another class path.
  const before = projects(); learn(); say('changed'); await until(() => told.all === 2);
  assert.deepEqual(projects(), before, 'a library of the tests is not in the projects'); assert.deepEqual(count(), [2, 2, 2]);
  // A reload that somebody asks for: once with the command, and once when the engine is through.
  await workbench.resyncProject({ projectUri: uri, allowProjectExecution: true }); assert.deepEqual(count(), [3, 3, 3]);
  say('done'); await until(() => told.all === 4); assert.deepEqual([projects(), count()], [before, [4, 4, 4]]);
  // Reading the projects makes the engine say nothing, so it ends there. A reading that nobody had news for is none for anybody.
  const read = reads(), { buildReadings } = workbench.getSnapshot(); await wait(2500); assert.equal(reads(), read); for (let turn = 0; turn < 3; turn++) await workbench.refresh();
  assert.deepEqual([reads(), count(), workbench.getSnapshot().buildReadings], [read + 3, [4, 4, 4], buildReadings]);
});

test('the news of an engine that was busy when it was asked is told with the reading that comes to an end', async t => {
  const f = await opened(t), { java, workbench, say } = f, told = listening(f), base = java.requestWorkspaceCommand; let fails = 1;
  java.requestWorkspaceCommand = async (name, args) => { if (name === 'java.project.getAll' && args.length && fails-- > 0) throw Error('busy'); return base(name, args); };
  say('done'); await until(() => fails < 1); await wait(50); assert.equal(told.all, 0);
  await workbench.refresh(); assert.equal(told.all, 1); await workbench.refresh(); assert.equal(told.all, 1);
});

test('a method of a test gets its mark when only the class path of the tests has changed', async t => {
  const f = await opened(t), { root, vscode, java, workbench, learn, knows, say } = f, document = fakeDocument(SOURCE, { path: '/p/src/demo/Main.java' }), sent = [], asked = [], never = () => ({ dispose() {} });
  // The engine finds the method of the library only once it has the library, and says where it stands only when it has the source.
  let text = 'package check;\n\npublic interface Check {\n    void check();\n}\n', at = { line: 0, character: 0 };
  java.whenIndexed = async () => true; java.start = async () => {};
  java.engineLocations = async (kind, { position }) => { asked.push(kind); return kind === 'super' && position.line === 3 && knows() ? [{ uri: CHECK, range: { start: at, end: at } }] : []; };
  const library = { uri: { scheme: 'jdt', authority: 'contents', path: '/check.jar/check/Check.class', fsPath: '/check.jar/check/Check.class', toString: () => CHECK }, languageId: 'java', version: 1, isClosed: false, getText: () => text };
  const window = { ...vscode, Position, Range, Uri: { parse: value => value.startsWith('jdt:') ? library.uri : document.uri },
    workspace: { isTrusted: true, textDocuments: [document], getWorkspaceFolder: () => ({ name: 'demo', uri: { fsPath: root } }), getConfiguration: () => ({ get: (key, fallback) => fallback }), openTextDocument: async uri => uri === library.uri ? library : document, onDidChangeTextDocument: never },
    window: { visibleTextEditors: [{ document, visibleRanges: [new Range(new Position(0, 0), new Position(9, 0))] }], onDidChangeVisibleTextEditors: never, onDidChangeTextEditorVisibleRanges: never },
    commands: { registerCommand: never, executeCommand: async (id, value) => { if (id === SET) sent.push(value.marks.map(mark => [mark.kind, mark.line])); return id === START || id === SET; } } };
  const marks = registerInheritanceMarks(window, { java, mode: () => 'intellij', delay: 5 }); t.after(() => marks.dispose());
  await until(() => asked.includes('super')); await wait(300); assert.deepEqual(sent.at(-1) ?? [], []);
  learn(); const count = asked.length; await workbench.refresh(); await wait(300); assert.equal(asked.length, count, 'the projects are the same');
  say('changed'); await until(() => sent.at(-1)?.length); assert.deepEqual(sent.at(-1), [['implementing', 3]]);
  // A reload brings the sources of the library, in which the method stands at another place, and one a version whose method has a body.
  const again = async () => { const before = asked.length; say('done'); await until(() => asked.length > before); await wait(300); };
  text = '// A check.\npackage check;\n\n/** A check. */\npublic interface Check {\n    void check();\n}\n'; at = { line: 5, character: 9 }; await again(); assert.deepEqual(sent.at(-1), [['implementing', 3]]);
  text = text.replace('void check();', 'default void check() { }'); at = { line: 5, character: 17 }; await again(); assert.deepEqual(sent.at(-1), [['overriding', 3]]);
});
