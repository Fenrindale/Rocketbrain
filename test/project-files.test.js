'use strict';

// Rename, Delete, Move, Copy, Cut, Paste and Copy Path of the Project tool window (src/project-files-vscode.js) on real files,
// with an editor that applies the edits and a stand-in for the Java engine.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { conflictRow, deleteForm, describeTarget, engineEdits, moveForm, nameProblem, packageEdit, pathRows, renameForm, safeDeleteForm, topMost } = require('../src/project-files');
const { createMoveGuard, createProjectDrag } = require('../src/project-files-vscode');
const { CALC, DIRECTORY, FILE, MAIN, TEST, exists, host, ok, rangeAt, uri } = require('./project-files-fixture');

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

test('Rename of a class shows what Lombok will not make any more before it writes anything', async t => {
  const view = await host(t), word = rangeAt(MAIN, 'Calc.add');
  view.answers.set('textDocument/rename', () => ({ documentChanges: [{ textDocument: { uri: view.link('src/demo/Calc.java') }, edits: [{ range: rangeAt(CALC, 'Calc'), newText: 'Sums' }] }, { kind: 'rename', oldUri: view.link('src/demo/Calc.java'), newUri: view.link('src/demo/Sums.java') }],
    lombok: { unsure: [{ uri: view.link('src/app/Main.java'), range: word, text: 'This place stays' }], isComplete: true } }));
  view.steps.push(ok({ name: 'Sums' }), undefined); assert.equal(await view.run('rename', view.row('src/demo/Calc.java')), undefined);
  const { kind, title, ok: accept, conflicts: [row, ...others] } = view.asked[1]; assert.deepEqual([kind, title, accept, others], ['conflicts', 'Conflicts Detected', 'Refactor Anyway', []]);
  assert.deepEqual([row.at[0].text, row.at.at(-1).text, row.text, row.line, row.from], ['This place stays', 'Main', MAIN.split('\n')[4], 4, word.start.character]);
  assert.deepEqual([await view.read('src/demo/Calc.java'), await exists(view.at('src/demo/Sums.java'))], [CALC, false], 'Cancel changes nothing');
  view.steps.push(ok({ name: 'Sums' }), { action: 'ok' }); assert.equal((await view.run('rename', view.row('src/demo/Calc.java'))).renamed, 1); assert.equal(await view.read('src/demo/Sums.java'), CALC.replace('Calc', 'Sums'));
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

const SAFE = ok({ checks: ['safe'] }), ANYWAY = { action: 'ok', checks: [] };
const usage = (view, file, text, word, from) => ({ uri: view.link(file), range: rangeAt(text, word, from) }), inTest = view => usage(view, 'test/demo/CalcTest.java', TEST, 'Calc', TEST.indexOf('adds'));

test('a safe delete shows the usages first and deletes only when told to', async t => {
  const view = await host(t);
  view.answers.set('references', () => [inTest(view), usage(view, 'src/demo/Calc.java', CALC, 'Calc'), usage(view, 'src/app/Main.java', MAIN, 'Calc')]);
  view.steps.push(SAFE, undefined);
  assert.equal(await view.run('delete', view.row('src/demo/Calc.java')), undefined);
  assert.deepEqual(view.requests, [['references', { textDocument: { uri: view.link('src/demo/Calc.java') }, position: rangeAt(CALC, 'Calc').start, context: { includeDeclaration: false } }]]);
  assert.deepEqual([view.progress[0].title, view.progress[0].cancellable], ['Looking for usages of class "Calc"', true]);
  const [form, window] = view.asked, own = path.basename(view.root);
  assert.deepEqual(form.checks.map(item => [item.label, item.checked]), [['Safe delete (with usage search)', true], ['Search in comments and strings', false], ['Search for text occurrences', true]]);
  assert.deepEqual([window.title, window.ok, window.find], ['Conflicts Detected', 'Refactor Anyway', true]);
  assert.deepEqual(window.conflicts.map(item => item.at.map(level => level.text)), [['Usage in import', own, 'app', 'Main'], ['Class static member access', own, 'demo', 'CalcTest', 'adds()']], 'usages in the deleted file itself are none');
  assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  view.steps.push(SAFE, ANYWAY);
  assert.deepEqual(await view.run('delete', view.row('src/demo/Calc.java')), { deleted: 1 });
  assert.equal(await exists(view.at('src/demo/Calc.java')), false);
});

test('Safe Delete in the Refactor menu of the tree asks once and looks for usages itself', async t => {
  const view = await host(t), row = view.row('src/demo/Calc.java');
  view.answers.set('references', () => [inTest(view)]);
  view.steps.push(undefined); await view.run('safeDeleteSelected', row);
  assert.deepEqual([view.asked[0].title, view.asked[0].label, view.asked[0].width], ['Safe Delete', 'Search for usages and delete class "Calc"?', 449]);
  view.steps.push(ok(), undefined); await view.run('safeDeleteSelected', row);
  assert.deepEqual(view.asked.slice(1).map(form => form.title), ['Safe Delete', 'Conflicts Detected']); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  // The import and the call in Main are shown too: the engine named nothing in that file, and it can be an old index.
  assert.deepEqual(view.asked.at(-1).conflicts.map(item => [path.basename(item.file), item.line]), [['Main.java', 2], ['Main.java', 4], ['CalcTest.java', 5]]);
  await fs.rm(view.at('src/app/Main.java')); await fs.rm(view.at('test/demo/CalcTest.java')); view.requests.length = 0; view.steps.push(ok());
  assert.deepEqual(await view.run('safeDeleteSelected', row), { deleted: 1 }); assert.equal(await exists(view.at('src/demo/Calc.java')), false);
  assert.deepEqual(view.requests, [], 'a name that no Java file has needs no engine');
});

test('the usages a safe delete found go to the Find tool window, which can go on with the delete', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'); await fs.rm(view.at('src/app/Main.java'));
  view.answers.set('references', () => [inTest(view)]);
  const shown = async () => { view.ran.length = 0; view.steps.push(SAFE, { action: 'find', checks: [] }); await view.run('delete', calc); return view.ran.map(([, usages, newTab]) => { assert.equal(newTab, true); return usages; }); };
  const [conflicts, safe] = await shown();
  assert.deepEqual([conflicts.title, conflicts.caption, conflicts.actions], ['Conflicts', '', [{ label: 'Cancel' }]]);
  assert.deepEqual([safe.title, safe.name, safe.detail, safe.actions.map(action => action.label)], ['Safe Delete Conflicts', 'Calc', 'of demo', ['Rerun Safe Delete', 'Refactor', 'Cancel']]);
  assert.deepEqual(safe.places, [{ uri: view.link('test/demo/CalcTest.java'), line: 6, column: 23, endLine: 6, endColumn: 27, type: 'Class static member access' }]);
  const press = (usages, label) => { const { args } = usages.actions.find(action => action.label === label); return view.run('safeDelete', ...args); };
  view.steps.push(undefined); assert.equal(await press(safe, 'Rerun Safe Delete'), undefined);
  assert.deepEqual([view.asked.at(-1).title, await exists(view.at('src/demo/Calc.java'))], ['Safe Delete', true]);
  assert.equal(await press(safe, 'Refactor'), undefined, 'a button works once'); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  // Refactor looks once more. A usage that came in between is asked about, and those of the window are not.
  const [, old] = await shown(); await fs.writeFile(view.at('src/app/Main.java'), MAIN); view.steps.push(undefined); assert.equal(await press(old, 'Refactor'), undefined);
  assert.deepEqual(view.asked.at(-1).conflicts.map(item => path.basename(item.file)), ['Main.java', 'Main.java']); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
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

test('F6 from Project prepares the selected class once and sends only the nested destination to Java', async t => {
  const v = await host(t), source = 'src/demo/Calc.java', calls = [];
  v.java.refactoringWindows = { files: { async nesting(uri, text, root, current, refresh) {
    assert.equal(uri.fsPath, v.at(source)); assert.equal(text, CALC); assert.equal(root, v.at('src'));
    return async answer => { calls.push(answer); assert.ok(await current()); refresh(); };
  } } };
  v.steps.push({ action: 'preview', inner: 'demo.Owner', open: true, checks: ['comments'], folder: v.at('test'), package: 'ignored' });
  await v.run('moveSelected', v.row(source));
  assert.equal(v.asked[0].inner, true);
  assert.deepEqual(calls, [{ action: 'preview', values: { inner: 'demo.Owner', comments: true, texts: false, open: true } }]);
  assert.equal(v.refreshed(), 1); assert.deepEqual(v.requests, []);
  assert.equal(await v.read(source), CALC);
});

test('nested destination is unavailable for generated classes, multiple selections, drag and Database files', async t => {
  for (const mode of ['java', 'database']) {
    const v = await host(t, { mode }), calc = v.row('src/demo/Calc.java');
    await v.addGenerated('generated', { 'demo/Calc.java': CALC });
    let count = 0;
    v.java.refactoringWindows = { files: { nesting() { count++; } } };
    const inputs = mode === 'java' ? [[v.row('generated/demo/Calc.java')], [calc, [calc, v.row('src/app/Main.java')]], [calc, undefined, v.at('test')]] : [[calc]];
    for (const args of inputs) {
      v.steps.push(undefined); await v.run('moveSelected', ...args);
      assert.ok(!v.asked.at(-1).inner);
    }
    assert.equal(count, 0);
  }
});

test('revoking trust in Move prevents a nested answer from becoming a file operation', async t => {
  const v = await host(t);
  let writes = 0;
  v.java.refactoringWindows = { files: { nesting: () => () => { writes++; } } };
  v.steps.push(() => { v.vscode.workspace.isTrusted = false; return { action: 'ok', inner: 'demo.Container', checks: [] }; });
  await v.run('moveSelected', v.row('src/demo/Calc.java'));
  assert.equal(v.asked[0].inner, true); assert.equal(writes, 0); assert.equal(v.refusals.length, 1);
  assert.equal(await v.read('src/demo/Calc.java'), CALC);
});

test('Move of a package first asks where to, and lists the other source roots', async t => {
  const view = await host(t);
  await fs.rm(view.at('test/demo'), { recursive: true });
  view.steps.push({ action: 'root', checks: [] }, ok());
  assert.deepEqual(await view.run('moveSelected', view.row('src/demo')), { moved: 1 });
  assert.deepEqual(view.asked.map(request => request.title), ['Move Directory', 'Move Directory to Source Root']);
  assert.equal(await view.read('test/demo/Calc.java'), CALC, 'the package is the same');
});

test('the folder that a build fills is no place for own sources, and Rename leaves its packages alone', async t => {
  const view = await host(t), QCALC = 'package demo;\n\npublic class QCalc {\n}\n'; await view.addGenerated('bin/generated-sources/annotations', { 'demo/QCalc.java': QCALC }); view.answers.set('workspace/willRenameFiles', () => ({ changes: {} }));
  view.steps.push(undefined); await view.run('moveSelected', view.row('src/demo/Calc.java')); assert.deepEqual(view.asked[0].folder.choices, [view.at('src'), view.at('test')]);
  await fs.rm(view.at('test/demo'), { recursive: true }); view.steps.push({ action: 'root', checks: [] }, undefined); await view.run('moveSelected', view.row('src/demo')); assert.deepEqual(view.asked.at(-1).folder.choices, [view.at('test/demo')]);
  assert.deepEqual(await view.run('sourceRoots'), [view.at('src'), view.at('test')], 'what the Copy Class window offers');
  view.asked.length = 0; view.steps.push(ok({ name: 'sums' })); await view.run('rename', view.row('src/demo')); assert.deepEqual(view.asked.map(request => request.title), ['Rename'], 'there is one directory of the package only');
  assert.deepEqual([await exists(view.at('src/sums/Calc.java')), await view.read('bin/generated-sources/annotations/demo/QCalc.java')], [true, QCALC]);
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
  assert.deepEqual(drag.dropMimeTypes, ['application/vnd.code.tree.rocketbrain.project', 'text/uri-list', 'files']);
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

test('Ctrl copies the rows that are dragged, and files from outside the program are copied into the folder they are dropped on', async t => {
  const view = await host(t), outside = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-outside-')); t.after(() => fs.rm(outside, { recursive: true, force: true }));
  await fs.mkdir(path.join(outside, 'plans')); await fs.writeFile(path.join(outside, 'plans', 'roof.txt'), 'tiles\n'); await fs.writeFile(path.join(outside, 'Lamp.java'), 'package shelf;\n\npublic class Lamp {\n}\n');
  let isCtrl = true; view.vscode.DataTransferItem = class { constructor(value) { this.value = value; } };
  view.vscode.commands.executeCommand = (run => (id, ...args) => id === 'rocketbrain.desktop.dropWithCtrl' ? isCtrl : /project\.(?:move|copySelected|copyFromOutside)/u.test(id) ? view.run(id.split('.').at(-1), ...args) : run(id, ...args))(view.vscode.commands.executeCommand);
  view.vscode.Uri.parse ??= text => view.vscode.Uri.file(decodeURIComponent(new URL(text).pathname).replace(/^\/([A-Za-z]:)/u, '$1'));
  const drag = createProjectDrag(view.vscode), data = new Map(); drag.handleDrag([view.row('docs/readme.md')], data);
  view.steps.push(ok()); await drag.handleDrop(view.row('src/app'), data); assert.deepEqual([view.asked[0].title, view.asked[0].folder.value], ['Copy', view.at('src/app')]);
  assert.deepEqual([await exists(view.at('docs/readme.md')), await exists(view.at('src/app/readme.md'))], [true, true]);

  const names = ['plans', 'Lamp.java'].map(name => path.join(outside, name)), list = names.map(name => pathToFileURL(name).href).join('\r\n');
  const drop = async (target, isFiles = true) => { const item = isFiles ? { asFile: () => ({ name: 'plans' }) } : {}; await drag.handleDrop(target, new Map([['', item], ['text/uri-list', { asString: async () => list }]])); };
  isCtrl = false; view.steps.push(ok()); await drop(view.row('src/app/Main.java')); assert.deepEqual([view.asked[1].heading, view.asked[1].folder.value], ['Copy specified files and directories', view.at('src/app')]);
  assert.equal(await view.read('src/app/plans/roof.txt'), 'tiles\n'); assert.match(await view.read('src/app/Lamp.java'), /^package app;/u, 'a class gets the package of its new place');
  assert.deepEqual([await exists(names[0]), await fs.readFile(names[1], 'utf8')], [true, 'package shelf;\n\npublic class Lamp {\n}\n'], 'they stay where they were');
  // The addresses of a tab of an editor are no files, and a row that is no folder of the project takes nothing.
  await drop(view.row('docs'), false); await drop({ contextValue: 'rocketbrain.project.libraries' }); await drop(undefined); assert.deepEqual([view.asked.length, view.refusals], [2, []]);
});

test('the rows of Files are dragged as those of the Project window are', async t => {
  const view = await host(t); view.vscode.DataTransferItem = class { constructor(value) { this.value = value; } };
  const sent = [], row = (name, kind) => ({ resourceUri: view.vscode.Uri.file(view.at(name)), contextValue: `rocketbrain.dbFiles.${kind}`, parent: {} }), drag = createProjectDrag({ ...view.vscode, commands: { executeCommand: async (...call) => { sent.push(call); } } }, 'rocketbrain.dbFiles');
  assert.equal(drag.dropMimeTypes[0], 'application/vnd.code.tree.rocketbrain.dbfiles');
  for (const target of [row('.', 'projectRoot'), row('src', 'directory'), row('src/app/Main.java', 'file.typed'), row('x.sql', 'console')]) {
    const data = new Map(); drag.handleDrag([row('docs/readme.md', 'file.typed'), row('notes.sql', 'console')], data); await drag.handleDrop(target, data);
  }
  const moves = sent.filter(([id]) => id === 'rocketbrain.project.moveSelected'); assert.deepEqual(moves.map(([, , rows, to]) => [rows.length, path.normalize(to)]), [[1, path.normalize(view.at('.'))], [1, path.normalize(view.at('src'))], [1, path.normalize(view.at('src/app'))]]);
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
  assert.deepEqual(view.ran, [['revealFileInOS', path.join('src', 'demo', 'Calc.java')], ['rocketbrain.editor.openInApplication', path.join('src', 'demo', 'Calc.java')], ['rocketbrain.desktop.showFilePath', path.join('src', 'demo', 'Calc.java')], ['workbench.action.terminal.newWithCwd', path.join('src', 'demo')]]);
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
  const boxes = form => [form.width, ...form.checks.map(item => `${item.label}${item.checked ? ' *' : ''}${item.off ? ' (off)' : ''}${item.under ? ` < ${item.under}` : ''}`)], SAFE_BOX = 'Safe delete (with usage search) *', WORDS = 'Search in comments and strings', TEXTS = 'Search for text occurrences';
  assert.deepEqual(boxes(deleteForm([type('class')])), [449, SAFE_BOX, `${WORDS} < safe`, `${TEXTS} * < safe`]);
  assert.deepEqual(boxes(deleteForm([type('class'), make('notes.txt')])), [449, SAFE_BOX, `${WORDS} * < safe`, `${TEXTS} * < safe`]);
  assert.deepEqual(boxes(deleteForm([make('notes.txt')])), [258, SAFE_BOX, `${WORDS} * < safe`]);
  const own = path.join(source, 'demo', 'deep'), deep = describeTarget({ file: own, directory: true }, { sourceRoot: source }), asked = targets => safeDeleteForm(targets).label.slice('Search for usages and delete '.length);
  assert.deepEqual([[type('class')], [deep], [directory('docs')], [make('notes.txt'), type('enum'), type('enum'), directory('a')]].map(asked), ['class "Level"?', 'package "demo.deep"?', 'directory "docs"?', '2 enums and 1 directory and 1 file?']);
  assert.deepEqual([boxes(safeDeleteForm([type('class')])), boxes(safeDeleteForm([type('class')], { comments: true, texts: false })), boxes(safeDeleteForm([directory('docs')]))], [[449, WORDS, `${TEXTS} *`], [449, `${WORDS} *`, TEXTS], [449, `${WORDS} *`]]);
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
