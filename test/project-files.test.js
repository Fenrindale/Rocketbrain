'use strict';

// Rename, Delete, Move, Copy, Cut, Paste and Copy Path of the Project tool window (src/project-files-vscode.js) on real files,
// with an editor that applies the edits and a stand-in for the Java engine.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { conflictRow, deleteForm, describeTarget, engineEdits, moveForm, nameProblem, packageEdit, pathRows, renameForm, topMost } = require('../src/project-files');
const { createMoveGuard, createProjectDrag, registerProjectFiles } = require('../src/project-files-vscode');

const uri = fsPath => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath, path: fsPath.replaceAll('\\', '/'), toString: () => pathToFileURL(fsPath).href });
const exists = file => fs.stat(file).then(() => true, () => false);
const FILE = 'rocketbrain.project.file', DIRECTORY = 'rocketbrain.project.directory';
const CALC = 'package demo;\n\npublic class Calc {\n  static int add(int a, int b) { return a + b; }\n}\n';
const TEST = 'package demo;\n\nimport org.junit.jupiter.api.Test;\n\nclass CalcTest {\n  @Test void adds() { Calc.add(1, 2); }\n}\n';
const MAIN = 'package app;\n\nimport demo.Calc;\n\nclass Main { int x = Calc.add(1, 2); }\n';

const rangeAt = (text, word, from = 0) => {
  const start = text.indexOf(word, from), line = text.slice(0, start).split('\n').length - 1, character = start - (text.lastIndexOf('\n', start - 1) + 1);
  return { start: { line, character }, end: { line, character: character + word.length } };
};

async function host(t, { mode = 'java', trusted = true } = {}) {
  const parent = await fs.realpath(os.tmpdir()), root = await fs.mkdtemp(path.join(parent, 'rb-project-files-'));
  t.after(async () => { assert.equal(path.dirname(await fs.realpath(root)), parent); await fs.rm(root, { recursive: true, force: true }); });
  const at = (...names) => path.join(root, ...names);
  for (const [file, text] of [['src/demo/Calc.java', CALC], ['src/demo/notes.txt', 'notes\n'], ['src/app/Main.java', MAIN], ['test/demo/CalcTest.java', TEST], ['docs/readme.md', '# Read\n']]) {
    await fs.mkdir(path.dirname(at(file)), { recursive: true }); await fs.writeFile(at(file), text);
  }
  let isKeyboardTaken = false; const made = [], steps = [], asked = [], refusals = [], requests = [], commands = new Map(), opened = [], revealed = [], closed = [], answers = new Map(), ran = [], copied = [], guard = createMoveGuard();
  let clipboard = { files: [], cut: false }, refreshed = 0, covered, filesRefreshed = 0;
  const files = { selected: undefined };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class WorkspaceEdit { constructor() { this.texts = []; this.files = []; }
    set(file, edits) { this.texts.push([file, edits]); }
    renameFile(from, to) { this.files.push(['rename', from, to]); }
    deleteFile(file, options) { this.files.push(['delete', file, options]); } }
  const vscode = {
    Range, WorkspaceEdit, TextEdit: class { constructor(range, newText) { Object.assign(this, { range, newText }); } },
    Uri: { file: uri, from: value => uri(value.fsPath), parse: text => uri(fileURLToPath(text)) },
    env: { clipboard: { writeText: async text => { copied.push(text); } }, openExternal: async file => { ran.push(['external', path.basename(file.fsPath)]); } },
    workspace: {
      workspaceFolders: [{ uri: uri(root), name: 'sample' }], isTrusted: trusted, textDocuments: [], saveAll: async () => true, // No editor shows the changed files.
      async openTextDocument(file) { return { uri: file }; },
      async applyEdit(edit, options) {
        assert.deepEqual(options, { isRefactoring: true });
        covered = edit.files.filter(([kind]) => kind === 'rename').length ? guard.covers(edit.files.map(([, oldUri, newUri]) => ({ oldUri, newUri }))) : undefined;
        for (const [file, edits] of edit.texts) {
          let text = await fs.readFile(file.fsPath, 'utf8');
          const offset = ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;
          for (const { start, end, newText } of edits.map(item => ({ start: offset(item.range.start), end: offset(item.range.end), newText: item.newText })).sort((a, b) => b.start - a.start)) text = text.slice(0, start) + newText + text.slice(end);
          const document = { uri: file, isDirty: true, async save() { await fs.writeFile(this.uri.fsPath, text); this.isDirty = false; return true; } };
          vscode.workspace.textDocuments = [...vscode.workspace.textDocuments, document];
        }
        for (const [kind, from, to] of edit.files) {
          if (kind !== 'rename') { await fs.rm(from.fsPath, { recursive: to.recursive }); continue; }
          await fs.rename(from.fsPath, to.fsPath);
          for (const document of vscode.workspace.textDocuments) { const inside = path.relative(from.fsPath, document.uri.fsPath); if (!inside.startsWith('..')) document.uri = uri(path.join(to.fsPath, inside)); }
        }
        return true;
      }
    },
    window: { async showTextDocument(document) { opened.push(path.basename(document.uri.fsPath)); },
      tabGroups: { all: [{ tabs: [{ input: { uri: uri(at('src/demo/Calc.java')) } }, { input: { uri: uri(at('docs/readme.md')) } }] }], async close(tabs) { closed.push(...tabs.map(tab => path.basename(tab.input.uri.fsPath))); } } },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, ...args) {
        if (id === 'rocketbrain.desktop.projectItemDialog') { asked.push(args[0]); const step = steps.shift(); return typeof step === 'function' ? step(args[0]) : step; }
        if (id === 'rocketbrain.desktop.refusalDialog') { refusals.push(args); return undefined; }
        if (id === 'rocketbrain.desktop.fileClipboard') { const [request] = args; if (request.action === 'read') return clipboard; clipboard = { files: request.files ?? [], cut: request.cut === true }; return undefined; }
        if (id === 'rocketbrain.project.revealUri') { revealed.push(path.relative(root, args[0].fsPath).split(path.sep).join('/')); isKeyboardTaken ||= args[1]?.focus !== false; return true; }
        if (id === 'rocketbrain.localHistory.created') { made.push(args[0].map(({ fsPath }) => path.relative(root, fsPath).split(path.sep).join('/'))); return undefined; }
        ran.push([id, ...args.map(item => item?.fsPath ? path.relative(root, item.fsPath) : item?.cwd ? path.relative(root, item.cwd) : item)]);
        return undefined;
      }
    }
  };
  const row = file => ({ resourceUri: uri(at(file)), contextValue: path.extname(file) ? FILE : DIRECTORY }), projectView = { selection: [], activeItem: undefined };
  const api = registerProjectFiles({ subscriptions: [] }, vscode, { projectView, getMode: () => mode, filesSelection: () => files.selected, refreshFiles() { filesRefreshed++; }, project: { availableSourceRoots: async () => [uri(at('src')), uri(at('test'))], refresh() { refreshed++; } },
    java: { projectFiles: { guard, async request(method, params) { requests.push([method, params]); return answers.get(method)?.(params); } } } });
  t.after(() => api.dispose());
  return { made, files, filesRefreshed: () => filesRefreshed, vscode, root, at, row, steps, asked, refusals, requests, answers, opened, revealed, closed, ran, copied, projectView, refreshed: () => refreshed, isKeyboardTaken: () => isKeyboardTaken, covered: () => covered, clipboard: () => clipboard,
    run: (name, ...args) => commands.get('rocketbrain.project.' + name)(...args), read: file => fs.readFile(at(file), 'utf8'), link: file => pathToFileURL(at(file)).href };
}
const ok = (more = {}) => request => ({ action: 'ok', checks: [], ...request.folder && { folder: request.folder.value }, ...request.package && { package: request.package.value }, ...request.name && { name: request.name.value }, ...more });

test('Rename of a class changes its file and every usage the engine names', async t => {
  const view = await host(t);
  view.answers.set('textDocument/rename', () => ({ documentChanges: [
    { textDocument: { uri: view.link('src/demo/Calc.java') }, edits: [{ range: rangeAt(CALC, 'Calc'), newText: 'Sums' }] },
    { textDocument: { uri: view.link('test/demo/CalcTest.java') }, edits: [{ range: rangeAt(TEST, 'Calc', TEST.indexOf('adds')), newText: 'Sums' }] },
    { kind: 'rename', oldUri: view.link('src/demo/Calc.java'), newUri: view.link('src/demo/Sums.java') }] }));
  view.steps.push(ok({ name: 'Sums' }));
  assert.deepEqual(await view.run('rename', view.row('src/demo/Calc.java')), { renamed: 1, files: 2, folder: view.root });
  assert.equal(view.asked[0].label, "Rename class 'demo.Calc' and its usages to:");
  assert.deepEqual(view.requests[0][1].position, rangeAt(CALC, 'Calc').start);
  assert.equal(await view.read('src/demo/Sums.java'), CALC.replace('Calc', 'Sums'));
  assert.match(await view.read('test/demo/CalcTest.java'), /class CalcTest[\s\S]*Sums\.add/u);
  assert.equal(await exists(view.at('src/demo/Calc.java')), false);
  assert.equal(view.covered(), true, 'the editor does not ask the engine a second time');
  assert.deepEqual([view.revealed, view.refreshed()], [['src/demo/Sums.java'], 1]); assert.equal(view.isKeyboardTaken(), false, 'the user may be typing in another window by then');
});

test('Rename refuses a name Java cannot use or a file that is there, and asks again with it', async t => {
  const view = await host(t);
  await fs.writeFile(view.at('src/demo/Other.java'), 'package demo;\n');
  view.steps.push(ok({ name: 'class' }), ok({ name: 'Other' }), undefined);
  assert.equal(await view.run('rename', view.row('src/demo/Calc.java')), undefined);
  assert.deepEqual(view.refusals, [['Cannot Rename', "Java cannot use 'class' as a name."], ['Cannot Rename', "'Other.java' is already there."]]);
  assert.deepEqual(view.asked.map(request => request.name.value), ['Calc', 'class', 'Other']);
  assert.equal(await view.read('src/demo/Calc.java'), CALC);
});

test('Rename of another file needs no engine and keeps its extension in the question', async t => {
  const view = await host(t);
  view.projectView.selection = [view.row('src/demo/notes.txt')];
  view.steps.push(ok({ name: 'plan.txt' }));
  await view.run('rename');
  assert.deepEqual(view.asked[0].name, { value: 'notes.txt', stem: 5 });
  assert.deepEqual([await exists(view.at('src/demo/plan.txt')), view.requests], [true, []]);
});

test('Rename File names the whole file, and a class that is named after it goes with it', async t => {
  const view = await host(t); view.vscode.window.activeTextEditor = { document: { uri: view.row('src/demo/Calc.java').resourceUri } };
  view.answers.set('textDocument/rename', () => ({ documentChanges: [{ textDocument: { uri: view.link('src/demo/Calc.java') }, edits: [{ range: rangeAt(CALC, 'Calc'), newText: 'Sums' }] }, { kind: 'rename', oldUri: view.link('src/demo/Calc.java'), newUri: view.link('src/demo/Sums.java') }] }));
  view.steps.push(ok({ name: 'a b.java' }), ok({ name: 'Sums.java' })); await view.run('renameFile');
  const [first] = view.asked; assert.deepEqual([first.title, first.width, first.label, first.name], ['Rename', 374, 'Rename file \'Calc.java\' and its usages to:', { value: 'Calc.java', stem: 4 }]); assert.deepEqual(first.checks.map(item => item.label), ['Search for references', 'Search in comments and strings']);
  assert.deepEqual(view.refusals, [['Cannot Rename', 'Java cannot use \'a b\' as a name.']]); assert.equal(await view.read('src/demo/Sums.java'), CALC.replace('Calc', 'Sums'));
  // With another ending it is a file like any other, and Database mode has no classes.
  view.steps.push(ok({ name: 'Sums.txt' })); await view.run('renameFile', view.row('src/demo/Sums.java')); assert.equal(await exists(view.at('src/demo/Sums.txt')), true); assert.equal(view.requests.length, 1);
  const database = await host(t, { mode: 'database' }); database.steps.push(ok({ name: 'plan.sql' })); await database.run('renameFile', database.row('src/demo/notes.txt').resourceUri); assert.equal(await exists(database.at('src/demo/plan.sql')), true);
  // A file that doesn't belong to the project isn't asked about.
  view.vscode.window.activeTextEditor.document.uri = { ...view.row('src/demo/Sums.txt').resourceUri, scheme: 'untitled' }; assert.equal(await view.run('renameFile'), undefined); assert.equal(view.asked.length, 3);
});

test('Rename of a package in two source roots asks for which, and changes both with their package lines', async t => {
  const view = await host(t);
  view.answers.set('workspace/willRenameFiles', () => ({ changes: { [view.link('src/app/Main.java')]: [{ range: rangeAt(MAIN, 'demo'), newText: 'sums' }] } }));
  view.steps.push({ action: 'all', checks: [] }, ok({ name: 'sums' }));
  await view.run('rename', view.row('src/demo'));
  assert.deepEqual(view.asked.map(request => [request.kind, request.title]), [['question', 'Rename Package Directories'], ['form', 'Rename']]);
  assert.equal(view.asked[1].label, "Rename package 'demo' and its usages to:");
  assert.equal(view.requests[0][1].files.length, 2);
  assert.match(await view.read('src/sums/Calc.java'), /^package sums;/u);
  assert.match(await view.read('test/sums/CalcTest.java'), /^package sums;/u);
  assert.match(await view.read('src/app/Main.java'), /^import sums\.Calc;/mu);
});

test('Delete without a usage search removes the file and closes its tab', async t => {
  const view = await host(t);
  view.steps.push(ok());
  assert.deepEqual(await view.run('delete', view.row('src/demo/Calc.java')), { deleted: 1 });
  assert.deepEqual([await exists(view.at('src/demo/Calc.java')), view.closed, view.requests], [false, ['Calc.java'], []]);
});

test('a safe delete shows the usages first and deletes only when told to', async t => {
  const view = await host(t);
  const usages = () => [{ uri: view.link('test/demo/CalcTest.java'), range: rangeAt(TEST, 'Calc', TEST.indexOf('adds')) }, { uri: view.link('src/demo/Calc.java'), range: rangeAt(CALC, 'Calc') }];
  view.answers.set('textDocument/references', usages);
  view.answers.set('textDocument/documentSymbol', () => [{ kind: 5, name: 'CalcTest', range: { start: { line: 4, character: 0 }, end: { line: 6, character: 1 } }, children: [{ kind: 6, name: 'adds()', range: { start: { line: 5, character: 2 }, end: { line: 5, character: 40 } } }] }]);
  view.steps.push(ok({ checks: ['safe'] }), undefined);
  assert.equal(await view.run('delete', view.row('src/demo/Calc.java')), undefined);
  assert.equal(view.asked[1].conflicts.length, 1, 'usages in the deleted file itself are none');
  assert.deepEqual(view.asked[1].conflicts[0].at.map(level => level.text), [path.basename(view.root), 'demo', 'CalcTest', 'adds()']);
  assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  view.steps.push(ok({ checks: ['safe'] }), { action: 'ok', checks: [] });
  assert.deepEqual(await view.run('delete', view.row('src/demo/Calc.java')), { deleted: 1 });
  assert.equal(await exists(view.at('src/demo/Calc.java')), false);
});

test('Safe Delete in the Refactor menu of the tree asks once and looks for usages itself', async t => {
  const view = await host(t), row = view.row('src/demo/Calc.java');
  view.answers.set('textDocument/references', () => [{ uri: view.link('test/demo/CalcTest.java'), range: rangeAt(TEST, 'Calc', TEST.indexOf('adds')) }]);
  view.steps.push(undefined); await view.run('safeDeleteSelected', row);
  assert.deepEqual(view.asked.map(form => form.title), ['Safe Delete']);
  view.steps.push(ok(), undefined); await view.run('safeDeleteSelected', row);
  assert.deepEqual(view.asked.slice(1).map(form => form.title), ['Safe Delete', 'Conflicts Detected']); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  view.answers.set('textDocument/references', () => []); view.steps.push(ok());
  assert.deepEqual(await view.run('safeDeleteSelected', row), { deleted: 1 }); assert.equal(await exists(view.at('src/demo/Calc.java')), false);
});

test('the usages a safe delete found go to the Find tool window, which can go on with the delete', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java');
  view.answers.set('textDocument/references', () => [{ uri: view.link('test/demo/CalcTest.java'), range: rangeAt(TEST, 'Calc', TEST.indexOf('adds')) }]);
  const shown = async () => { view.ran.length = 0; view.steps.push(ok({ checks: ['safe'] }), { action: 'find', checks: [] }); await view.run('delete', calc); return view.ran.map(([, usages, newTab]) => { assert.equal(newTab, true); return usages; }); };
  const [conflicts, safe] = await shown();
  assert.deepEqual([conflicts.title, conflicts.caption, conflicts.actions], ['Conflicts', '', [{ label: 'Cancel' }]]);
  assert.deepEqual([safe.title, safe.name, safe.detail, safe.actions.map(action => action.label)], ['Safe Delete Conflicts', 'Calc', 'of demo', ['Rerun Safe Delete', 'Refactor', 'Cancel']]);
  assert.deepEqual(safe.places, [{ uri: view.link('test/demo/CalcTest.java'), line: 6, column: 23, endLine: 6, endColumn: 27, type: 'Java reference' }]);
  const press = (usages, label) => { const { args } = usages.actions.find(action => action.label === label); return view.run('safeDelete', ...args); };
  view.steps.push(undefined); assert.equal(await press(safe, 'Rerun Safe Delete'), undefined);
  assert.deepEqual([view.asked.at(-1).title, await exists(view.at('src/demo/Calc.java'))], ['Safe Delete', true]);
  assert.equal(await press(safe, 'Refactor'), undefined, 'a button works once'); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  const [, again] = await shown(); assert.deepEqual(await press(again, 'Refactor'), { deleted: 1 }); assert.equal(await exists(view.at('src/demo/Calc.java')), false);
});

test('Delete takes a directory with what is in it, once, and never the project itself', async t => {
  const view = await host(t);
  view.steps.push({ action: 'ok', checks: [] });
  assert.deepEqual(await view.run('delete', view.row('src/demo'), [view.row('src/demo'), view.row('src/demo/Calc.java')]), { deleted: 1 });
  assert.equal(view.asked[0].kind, 'question');
  assert.deepEqual([await exists(view.at('src/demo')), await exists(view.at('src/app/Main.java'))], [false, true]);
  await view.run('delete', { resourceUri: uri(view.root), contextValue: DIRECTORY });
  assert.deepEqual([view.refusals.length, await exists(view.root)], [1, true]);
});

test('Move of a class gives it the package it goes to', async t => {
  const view = await host(t);
  view.answers.set('workspace/willRenameFiles', () => ({ documentChanges: [{ textDocument: { uri: view.link('src/app/Main.java') }, edits: [{ range: rangeAt(MAIN, 'demo.Calc'), newText: 'demo.math.Calc' }] }] }));
  view.steps.push(ok({ package: 'demo.math', open: true }));
  assert.deepEqual(await view.run('moveSelected', view.row('src/demo/Calc.java')), { moved: 1 });
  assert.equal(view.asked[0].heading, 'Move class demo.Calc');
  assert.match(await view.read('src/demo/math/Calc.java'), /^package demo\.math;/u);
  assert.match(await view.read('src/app/Main.java'), /^import demo\.math\.Calc;/mu);
  assert.deepEqual(view.opened, ['Calc.java']);
});

test('Move of a package first asks where to, and lists the other source roots', async t => {
  const view = await host(t);
  await fs.rm(view.at('test/demo'), { recursive: true });
  view.steps.push({ action: 'root', checks: [] }, ok());
  assert.deepEqual(await view.run('moveSelected', view.row('src/demo')), { moved: 1 });
  assert.deepEqual(view.asked.map(request => request.title), ['Move Directory', 'Move Directory to Source Root']);
  assert.equal(await view.read('test/demo/Calc.java'), CALC, 'the package is the same');
});

test('Move refuses a directory outside the project or inside itself', async t => {
  const view = await host(t);
  view.steps.push(ok({ folder: path.dirname(view.root) }), request => ok({ folder: path.join(view.root, 'docs', 'inner') })(request), undefined);
  assert.equal(await view.run('moveSelected', view.row('docs')), undefined);
  assert.equal(view.refusals.length, 2);
  assert.equal(await exists(view.at('docs/readme.md')), true);
});

test('Copy of files keeps their names, and one Java class has its own dialog', async t => {
  const view = await host(t);
  view.steps.push(ok({ folder: view.at('docs') }));
  assert.deepEqual(await view.run('copySelected', view.row('src/demo/notes.txt'), [view.row('src/demo/notes.txt'), view.row('src/app/Main.java')]), { copied: 2 });
  assert.equal(view.asked[0].heading, 'Copy specified files');
  assert.deepEqual([await view.read('docs/notes.txt'), await exists(view.at('docs/Main.java'))], ['notes\n', true]); assert.deepEqual(view.made, [['docs/notes.txt', 'docs/Main.java']], 'Local History has them by name');
  await view.run('copySelected', view.row('src/demo/Calc.java'));
  assert.deepEqual(view.ran, [['rocketbrain.java.copy', path.join('src', 'demo', 'Calc.java')]]);
});

test('rows that are dragged onto a folder open the Move window for it', async t => {
  const view = await host(t); view.vscode.DataTransferItem = class { constructor(value) { this.value = value; } }; view.vscode.commands.executeCommand = (run => (id, ...args) => id === 'rocketbrain.project.moveSelected' ? view.run('moveSelected', ...args) : run(id, ...args))(view.vscode.commands.executeCommand);
  const drag = createProjectDrag(view.vscode), drop = async (rows, target) => {
    const data = new Map(), folder = { children: rows }; drag.handleDrag(rows.map(row => Object.assign(row, { parent: folder })), data);
    for (const { value } of data.values()) JSON.stringify(value); // as the editor does
    await drag.handleDrop(target, data);
  };
  assert.deepEqual(drag.dropMimeTypes, ['application/vnd.code.tree.rocketbrain.project']);
  await fs.mkdir(view.at('tool'), { recursive: true }); await fs.writeFile(view.at('tool/pom.xml'), '<project/>\n');
  view.steps.push(ok()); await drop([view.row('tool')], view.row('docs')); assert.deepEqual([view.asked[0].title, view.asked[0].heading, view.asked[0].folder.value], ['Move', `Move directory ${view.at('tool')}`, view.at('docs')]);
  assert.deepEqual([await exists(view.at('tool')), await view.read('docs/tool/pom.xml')], [false, '<project/>\n']);
  // Onto a file it is the folder of the file. A class gets the package there, and outside of the sources it is a file like any other.
  view.steps.push(ok()); await drop([view.row('src/demo/Calc.java')], view.row('src/app/Main.java')); assert.equal(view.asked[1].package.value, 'app'); assert.equal(await exists(view.at('src/app/Calc.java')), true);
  view.steps.push(ok()); await drop([view.row('src/app/Calc.java')], view.row('docs')); assert.deepEqual([view.asked[2].package, view.asked[2].folder.value], [undefined, view.at('docs')]); assert.equal(await exists(view.at('docs/Calc.java')), true);
  // Escape in the window leaves everything as it is. Nothing is asked where nothing would move, and for rows that are no files.
  view.steps.push(undefined); await drop([view.row('docs/readme.md'), view.row('docs/Calc.java')], view.row('src/demo')); assert.equal(await exists(view.at('docs/readme.md')), true); assert.equal(view.asked.length, 4);
  await drop([view.row('docs/readme.md')], view.row('docs')); await drop([view.row('docs')], view.row('docs')); await drop([view.row('docs')], view.row('docs/tool')); await drop([{ contextValue: 'rocketbrain.project.libraries' }], view.row('docs')); await drop([view.row('docs')], { contextValue: 'rocketbrain.project.libraries' }); await drop([view.row('docs')], undefined);
  assert.deepEqual([view.asked.length, view.refusals], [4, []]);
});

test('Paste copies what was copied and moves what was cut', async t => {
  const view = await host(t);
  assert.equal(await view.run('copyFiles', view.row('src/demo/Calc.java')), 1);
  view.steps.push(ok());
  assert.deepEqual(await view.run('pasteFiles', view.row('src/app')), { copied: 1 });
  assert.match(await view.read('src/app/Calc.java'), /^package app;/u, 'a pasted class gets the package of its directory');
  await view.run('cutFiles', view.row('src/demo/notes.txt'));
  view.steps.push(ok());
  assert.deepEqual(await view.run('pasteFiles', view.row('docs/readme.md')), { moved: 1 });
  assert.deepEqual([await exists(view.at('docs/notes.txt')), await exists(view.at('src/demo/notes.txt')), view.clipboard().files], [true, false, []]);
  await view.run('pasteFiles', view.row('docs'));
  assert.equal(view.asked.length, 2, 'nothing is left to paste');
});

test('Copy Path/Reference writes the chosen form, and Open In hands the file over', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java');
  view.steps.push({ action: 'source', checks: [] }, { action: 'reference', checks: [] }, undefined);
  await view.run('copyPathReference', calc); await view.run('copyPathReference', calc, [calc, view.row('src/demo')]); await view.run('copyPathReference', calc);
  assert.deepEqual(view.copied, ['demo/Calc.java', 'demo'], 'a file inside a selected directory is part of it');
  for (const name of ['openInExplorer', 'openInApplication', 'openPathPopup', 'openInTerminal']) await view.run(name, calc);
  assert.deepEqual(view.ran, [['revealFileInOS', path.join('src', 'demo', 'Calc.java')], ['external', 'Calc.java'], ['rocketbrain.desktop.showFilePath', path.join('src', 'demo', 'Calc.java')], ['workbench.action.terminal.newWithCwd', path.join('src', 'demo')]]);
});

test('the Copy window of the editor knows the line of the caret, the repository and files outside the project', async t => {
  const view = await host(t, { mode: 'database' }), uri = view.row('src/demo/Calc.java').resourceUri;
  view.vscode.extensions = { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ getRepository: () => ({ rootUri: { fsPath: path.dirname(view.root) } }) }) } }) };
  view.vscode.window.activeTextEditor = { document: { uri, languageId: 'java' }, selection: { active: { line: 4 } } };
  view.steps.push({ action: 'line', checks: [] }, { action: 'repository', checks: [] }, { action: 'reference', checks: [] }, undefined);
  for (let turn = 0; turn < 4; turn++) await view.run('copyEditorPath');
  assert.deepEqual(view.copied, ['demo/Calc.java:5', `${path.basename(view.root)}/src/demo/Calc.java`]);
  assert.deepEqual(view.ran, [['rocketbrain.java.copyReference']]);
  view.vscode.window.activeTextEditor = undefined; await view.run('copyEditorPath', { ...uri, scheme: 'untitled' });
  assert.equal(view.asked.length, 4, 'a document without a file has no path');
});

test('the Files window of the Database mode works on the same files, which are only files there', async t => {
  const database = await host(t, { mode: 'database' }), untrusted = await host(t, { trusted: false });
  const shown = file => ({ resourceUri: database.row(file).resourceUri, contextValue: path.extname(file) ? 'rocketbrain.dbFiles.file' : 'rocketbrain.dbFiles.directory' });
  // The row chosen in Files: a Java class is renamed as a file, without the Java engine.
  database.files.selected = shown('src/demo/Calc.java');
  database.steps.push(ok({ name: 'Sum.java' }));
  await database.run('rename');
  assert.deepEqual([database.asked[0].name, await exists(database.at('src/demo/Sum.java')), await database.read('src/demo/Sum.java'), database.requests], [{ value: 'Calc.java', stem: 4 }, true, CALC, []]);
  // A directory goes with what is in it; the folder of the project itself is not a row of it.
  database.steps.push(ok());
  await database.run('delete', shown('docs'));
  assert.equal(await exists(database.at('docs')), false);
  await database.run('delete', { resourceUri: database.row('').resourceUri, contextValue: 'rocketbrain.dbFiles.projectRoot' });
  assert.equal(database.asked.length, 2);
  // Cut and Paste move a file to the directory chosen in Files; Open In and Reload from Disk work on the row as well.
  await database.run('cutFiles', shown('src/demo/notes.txt'));
  database.steps.push(ok());
  await database.run('pasteFiles', shown('src/app'));
  assert.deepEqual([await exists(database.at('src/app/notes.txt')), await exists(database.at('src/demo/notes.txt'))], [true, false]);
  await database.run('openInTerminal', shown('src/app/Main.java'));
  assert.deepEqual(database.ran.at(-1), ['workbench.action.terminal.newWithCwd', path.join('src', 'app')]);
  await database.run('reloadFromDisk');
  assert.deepEqual([database.refreshed() > 0, database.filesRefreshed()], [true, 1]);
  await untrusted.run('delete', untrusted.row('src/demo/Calc.java'));
  assert.deepEqual([untrusted.asked.length, untrusted.refusals.length], [0, 1]);
});

test('the words of the dialogs follow what is selected', () => {
  const root = path.resolve('/work/p'), source = path.join(root, 'src');
  const make = (name, text) => describeTarget({ file: path.join(source, 'demo', name), directory: false }, { text, sourceRoot: source });
  const type = (kind, name = 'Level') => make(`${name}.java`, `package demo;\npublic ${kind} ${name} {}\n`);
  assert.deepEqual(['enum', '@interface', 'interface', 'record'].map(kind => type(kind).word), ['enum', 'annotation', 'interface', 'record']);
  assert.equal(make('package-info.java', 'package demo;\n').kind, 'file');
  assert.deepEqual(renameForm(make('CalcTest.java', TEST), 'CalcTest').checks.map(item => item.label), ['Search in comments and strings', 'Search for text occurrences', 'Rename inheritors', 'Rename variables'], 'a test has no tests of its own');
  const directory = name => describeTarget({ file: path.join(root, name), directory: true });
  const label = targets => { const form = deleteForm(targets); return form.label ?? form.text.split('\n')[0]; };
  assert.equal(label([type('class', 'Calc'), type('class', 'Main')]), 'Delete 2 classes?');
  assert.equal(label([make('notes.txt'), type('enum')]), 'Delete 1 enum and 1 file?');
  assert.equal(label([directory('a'), directory('b')]), 'Delete 2 directories?');
  assert.equal(label([directory('a'), type('enum')]), 'Delete directory "a"?');
  assert.equal(moveForm([make('notes.txt'), directory('a')], { packages: [], roots: [], folder: source, project: root }).heading, 'Move specified elements');
  assert.deepEqual(pathRows(directory('docs'), { folder: root }).map(item => item.id), ['absolute', 'name', 'content', 'reference']);
  assert.equal(pathRows(make('notes.txt'), { folder: root, sourceRoot: source }).find(item => item.id === 'source').detail, 'demo/notes.txt', 'any file of a source root has a path in it');
  assert.deepEqual([nameProblem(type('enum'), 'A-b') !== undefined, nameProblem(make('notes.txt'), 'a/b') !== undefined, nameProblem(make('notes.txt'), 'b.txt')], [true, true, undefined]);
  const entries = [['a', true], ['a/b.txt', false], ['ab.txt', false], ['ab.txt', false]].map(([name, isDirectory]) => ({ file: path.join(root, name), directory: isDirectory }));
  assert.deepEqual(topMost(entries).map(entry => path.basename(entry.file)), ['a', 'ab.txt']);
});

test('the edits of the engine are taken once, and a package line is added only when it has none', () => {
  const edit = { range: rangeAt(CALC, 'demo'), newText: 'sums' };
  const { texts, renames } = engineEdits({ documentChanges: [{ textDocument: { uri: 'file:///a' }, edits: [edit] }, { textDocument: { uri: 'file:///a' }, edits: [{ ...edit }] }, { kind: 'rename', oldUri: 'file:///a', newUri: 'file:///b' }, { kind: 'create', uri: 'file:///c' }] });
  assert.deepEqual([[...texts], renames], [[['file:///a', [edit]]], [{ oldUri: 'file:///a', newUri: 'file:///b' }]]);
  assert.deepEqual(engineEdits(null).texts.size, 0);
  assert.deepEqual(packageEdit(CALC, 'Calc', 'sums'), { range: rangeAt(CALC, 'demo'), newText: 'sums' });
  assert.equal(packageEdit(CALC, 'Calc', 'sums', [edit]), undefined);
  assert.equal(packageEdit(CALC, 'Calc', 'demo'), undefined);
  assert.equal(packageEdit('class A {}\n', 'A', 'demo').newText, 'package demo;\n\n');
  const row = conflictRow(TEST, { file: path.resolve('/p/test/demo/CalcTest.java'), project: path.resolve('/p'), range: rangeAt(TEST, 'Calc', TEST.indexOf('adds')) });
  assert.deepEqual([row.line, row.detail, row.text, row.source[row.line - row.first].slice(row.from, row.to)], [5, '6', '@Test void adds() { Calc.add(1, 2); }', 'Calc']);
});
