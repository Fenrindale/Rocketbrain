'use strict';

// Safe Delete of files, folders and packages in the Project tree on real files: what is searched, what is asked, and what never ends in
// a deletion (src/safe-delete-vscode.js, src/project-files-vscode.js).

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { CALC, MAIN, TEST, exists, host, ok, rangeAt, uri } = require('./project-files-fixture');

const ANYWAY = { action: 'ok', checks: [] }, BOTH = ok({ checks: ['comments', 'occurrences'] });
const write = async (view, files) => { for (const [name, text] of Object.entries(files)) { await fs.mkdir(path.dirname(view.at(name)), { recursive: true }); await fs.writeFile(view.at(name), text); } };
const directory = (view, name) => ({ ...view.row(name), contextValue: 'rocketbrain.project.directory' });
/** The rows of the last Conflicts Detected as `kind file:line`. */
const rows = view => view.asked.at(-1).conflicts?.map(item => `${item.at[0].text} ${path.basename(item.file)}:${item.line + 1}`);
/** Runs Safe Delete with the first answer, and answers nothing to what it asks then. */
const look = async (view, row, answer = BOTH) => { view.asked.length = 0; view.steps.length = 0; view.steps.push(answer, undefined); return view.run('safeDeleteSelected', row); };

test('Safe Delete of a file finds the paths to it, and its name in other files when that is ticked', async t => {
  const view = await host(t), notes = view.row('src/demo/notes.txt');
  await write(view, { 'docs/readme.md': '# Read\n[notes](../src/demo/notes.txt)\nAll of notes.txt.\n', 'src/app/Reader.java': 'package app;\n\n// opens notes.txt\nclass Reader { String file = "demo/notes.txt"; }\n' });
  await look(view, notes, ok({ checks: ['comments'] }));
  assert.deepEqual([view.asked[0].title, view.asked[0].label, view.asked[0].checks.map(item => [item.label, item.checked])], ['Safe Delete', 'Search for usages and delete file "notes.txt"?', [['Search in comments and strings', true]]]);
  assert.deepEqual(rows(view), ['Unclassified Reader.java:4', 'Unclassified readme.md:2', 'Non-code usages Reader.java:3', 'Non-code usages readme.md:3']);
  await look(view, notes, ok());
  assert.deepEqual(rows(view), ['Unclassified Reader.java:4', 'Unclassified readme.md:2'], 'a path is a usage in any case');
  assert.equal(await exists(view.at('src/demo/notes.txt')), true); assert.deepEqual(view.requests, [], 'a file that is no class needs no engine');
  await fs.rm(view.at('docs/readme.md')); await fs.rm(view.at('src/app/Reader.java')); view.steps.length = 0; view.steps.push(ok({ checks: ['comments'] }));
  assert.deepEqual(await view.run('safeDeleteSelected', notes), { deleted: 1 }); assert.equal(await exists(view.at('src/demo/notes.txt')), false);
});

test('a file that is named without its ending is not deleted without a question', async t => {
  const view = await host(t); await write(view, { 'web/src/components/Button.tsx': 'export const B = 1;\n', 'web/src/App.tsx': "import { B } from '@/components/Button';\n", 'src/i18n/messages.properties': 'a=b\n', 'src/app/Texts.java': 'package app;\n\nclass Texts { Object all = java.util.ResourceBundle.getBundle("i18n.messages"); }\n' });
  for (const [row, uses] of [[view.row('web/src/components/Button.tsx'), ['Unclassified App.tsx:1']], [directory(view, 'web/src/components'), ['Unclassified App.tsx:1']], [view.row('src/i18n/messages.properties'), ['Unclassified Texts.java:3']]]) {
    await look(view, row, ok()); assert.deepEqual(rows(view), uses); assert.equal(await exists(row.resourceUri.fsPath), true);
  }
});

test('Safe Delete of a package looks for every class in it, and a use inside of it is none', async t => {
  const view = await host(t), demo = directory(view, 'src/demo');
  await write(view, { 'src/demo/Other.java': 'package demo;\n\nclass Other { Calc calc; }\nclass Second { }\n', 'src/demo/deep/Low.java': 'package demo.deep;\n\npublic class Low { }\n', 'src/app/Main.java': MAIN + 'class More extends demo.deep.Low { }\n', 'beans.xml': '<bean class="demo.Calc"/>\n<scan base="demo.deep"/>\n' });
  view.answers.set('references', ({ textDocument }) => textDocument.uri.endsWith('/Calc.java') ? [{ uri: view.link('src/app/Main.java'), range: rangeAt(MAIN, 'Calc', MAIN.indexOf('x =')) }, { uri: view.link('src/demo/Other.java'), range: { start: { line: 2, character: 14 }, end: { line: 2, character: 18 } } }] : []);
  await look(view, demo);
  assert.deepEqual([view.asked[0].label, view.asked[0].checks.map(item => item.checked)], ['Search for usages and delete package "demo"?', [true, true]]);
  assert.deepEqual(view.requests.map(([, params]) => params.textDocument.uri).sort(), [view.link('src/demo/Calc.java'), view.link('src/demo/deep/Low.java')], 'only the classes whose name stands somewhere else');
  assert.deepEqual(rows(view), ['Class static member access Main.java:5', 'Usage in extends/implements clause Main.java:6', 'Class static member access CalcTest.java:6', 'Unclassified beans.xml:1', 'Unclassified beans.xml:2']);
  assert.equal(await exists(view.at('src/demo')), true);
  view.steps.length = 0; view.steps.push(BOTH, ANYWAY); assert.deepEqual(await view.run('safeDeleteSelected', demo), { deleted: 1 }); assert.equal(await exists(view.at('src/demo')), false);
  assert.deepEqual(view.deleted, [['src/demo', { recursive: true, ignoreIfNotExists: false, folder: true }]], 'Undo of the editor has to know that it was a folder');
});

test('a configuration that names the class is a usage, whatever is ticked', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'); await fs.rm(view.at('src/app/Main.java')); await fs.rm(view.at('test/demo/CalcTest.java'));
  await write(view, { 'beans.xml': '<bean class="demo.Calc"/>\n<!-- demo.Calc -->\n' }); await look(view, calc, ok()); assert.deepEqual([rows(view), view.requests], [['Unclassified beans.xml:1'], []]);
  await look(view, calc); assert.deepEqual(rows(view), ['Unclassified beans.xml:1', 'Non-code usages beans.xml:2']);
});

test('the import of a whole package is a usage only when nothing of that package stays', async t => {
  const view = await host(t); await write(view, { 'src/app/All.java': 'package app;\n\nimport demo.*;\n\nclass All { }\n' }); await fs.rm(view.at('src/app/Main.java'));
  await look(view, directory(view, 'src/demo')); assert.deepEqual(rows(view), ['Class static member access CalcTest.java:6'], 'the tests have it too');
  await fs.rm(view.at('test/demo/CalcTest.java')); await look(view, directory(view, 'src/demo')); assert.deepEqual(rows(view), ['Usage in import All.java:3']);
});

test('Safe Delete of a folder finds the paths into it and the classes below it', async t => {
  const view = await host(t); await write(view, { 'docs/pic/a.png': Buffer.from([1, 0, 1]), 'index.html': '<img src="docs/pic/a.png">\nthe docs\n', 'build.gradle': "from('docs')\n" });
  await look(view, directory(view, 'docs'));
  assert.deepEqual([view.asked[0].label, view.asked[0].caption, view.asked[0].checks.length], ['Search for usages and delete directory "docs"?', 'Undo may not bring all of it back.', 1]);
  assert.deepEqual(rows(view), ['Unclassified index.html:1', 'Non-code usages build.gradle:1']);
  await look(view, directory(view, 'src')); assert.deepEqual([view.asked[0].label, rows(view)], ['Search for usages and delete directory "src"?', ['Class static member access CalcTest.java:6']]);
});

test('several rows are searched as one, and what they use of each other does not count', async t => {
  const view = await host(t), chosen = [view.row('src/demo/Calc.java'), view.row('src/app/Main.java'), view.row('test/demo/CalcTest.java'), view.row('src/demo/notes.txt')];
  view.steps.push(BOTH); assert.deepEqual(await view.run('safeDeleteSelected', chosen[0], chosen), { deleted: 4 });
  assert.equal(view.asked[0].label, 'Search for usages and delete 3 classes and 1 file?'); assert.equal(view.asked.length, 1);
});

test('a search that was stopped or failed deletes nothing and says so', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java');
  view.answers.set('references', () => { view.token.isCancellationRequested = true; return []; });
  assert.equal(await look(view, calc), undefined);
  assert.deepEqual(view.refusals, [['Safe Delete', 'The usage search was stopped, so nothing was deleted.']]);
  view.token.isCancellationRequested = false; view.refusals.length = 0; view.answers.set('references', () => { throw Error('Java project indexing has not finished.'); });
  await look(view, calc); assert.deepEqual([view.refusals.length, view.refusals[0][0], view.refusals[0][1].split('\n').slice(0, 2)], [1, 'Safe Delete', ['The usage search failed, so nothing was deleted.', 'Java project indexing has not finished.']]);
  // No answer is no "nothing found".
  view.refusals.length = 0; let listener; view.token.onCancellationRequested = run => { listener = run; return { dispose() { listener = undefined; } }; };
  // An engine that is still starting does not keep the search from being stopped.
  view.answers.set('references', () => { setTimeout(() => { view.token.isCancellationRequested = true; listener(); }, 20); return new Promise(() => {}); }); await look(view, calc);
  assert.deepEqual([view.refusals, listener], [[['Safe Delete', 'The usage search was stopped, so nothing was deleted.']], undefined]); view.token.isCancellationRequested = false;
  view.refusals.length = 0; view.answers.set('references', () => undefined); await look(view, calc);
  assert.match(view.refusals[0][1], /gave no answer for demo\.Calc/u); assert.deepEqual([view.asked.length, await exists(view.at('src/demo/Calc.java'))], [1, true]);
});

test('files that changed while a window was open are searched again before anything goes away', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'); await fs.rm(view.at('src/app/Main.java')); view.answers.set('references', () => []);
  let isLate = false;
  view.steps.push(BOTH, async () => { await write(view, { 'src/app/Main.java': MAIN }); return ANYWAY; }, () => { isLate = true; return undefined; });
  assert.equal(await view.run('safeDeleteSelected', calc), undefined);
  assert.deepEqual([isLate, rows(view)], [true, ['Usage in import Main.java:3', 'Class static member access Main.java:5']], 'only what is new is asked about'); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  // The last look can be stopped too.
  view.steps.push(BOTH, () => { view.token.isCancellationRequested = true; return ANYWAY; }); await view.run('safeDeleteSelected', calc); view.token.isCancellationRequested = false;
  assert.deepEqual([view.refusals.length, await exists(view.at('src/demo/Calc.java'))], [1, true]); view.progress.length = 0;
  // A change that brings no new usage is not asked about.
  view.steps.push(BOTH, async () => { await write(view, { 'docs/readme.md': '# Another text\n' }); return ANYWAY; }); view.asked.length = 0;
  assert.deepEqual([await view.run('safeDeleteSelected', calc), view.asked.length, view.progress.length], [{ deleted: 1 }, 2, 3]);
});
test('a file that is written while the search runs is searched once more, and a log that grows is not', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'); await fs.rm(view.at('test/demo/CalcTest.java')); await write(view, { 'src/app/Main.java': 'package app;\n\nclass Main { Object Calc; }\n', 'app.log': 'one\n' });
  let count = 0; view.answers.set('references', async () => { if (!count++) await write(view, { 'src/app/Late.java': 'package app;\n\nimport demo.Calc;\n' }); return []; });
  assert.equal(await look(view, calc), undefined); assert.deepEqual([rows(view), view.asked.length, count], [['Usage in import Late.java:3'], 2, 2]);
  await fs.rm(view.at('src/app/Late.java')); view.answers.set('references', async () => { count++; await write(view, { 'app.log': 'one\ntwo ' + count }); return []; }); count = 0;
  view.steps.length = 0; view.steps.push(BOTH); assert.deepEqual([await view.run('safeDeleteSelected', calc), count], [{ deleted: 1 }, 1]);
});
test('files that change in the second search too are told before anything goes away', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'); let count = 0; await fs.rm(view.at('src/app/Main.java'));
  await write(view, { 'test/demo/CalcTest.java': 'package demo;\nclass CalcTest { void m() { Calc(); } }\n' }); // Its name is there, so the engine is asked.
  view.answers.set('references', async () => { count++; await write(view, count === 1 ? { 'docs/new.md': 'x\n' } : { 'src/app/Main.java': MAIN }); return []; });
  await look(view, calc); assert.deepEqual([count, view.asked.at(-1).title, view.asked.at(-1).text], [2, 'Safe Delete', 'Usages may be missing, because not everything was searched:\n\nFiles of the project changed while they were searched.']);
  assert.equal(await exists(view.at('src/demo/Calc.java')), true);
  // With another change behind each answer the question comes once.
  count = 0; await fs.rm(view.at('src/app/Main.java')); view.answers.set('references', async () => { await write(view, { 'docs/new.md': 'x'.repeat(++count + 1) }); return []; }); view.asked.length = 0; view.steps.length = 0; view.steps.push(BOTH, ANYWAY);
  assert.deepEqual([await view.run('safeDeleteSelected', calc), view.asked.length], [{ deleted: 1 }, 2]);
});

test('what is typed into a file that goes away is saved before it goes', async t => {
  const view = await host(t), saved = [], calc = view.row('src/demo/Calc.java');
  view.steps.push(BOTH, () => { view.vscode.workspace.textDocuments = [{ uri: uri(view.at('src/demo/Calc.java')), isDirty: true, version: 7, getText: () => CALC + '// more\n', async save() { saved.push(await exists(view.at('src/demo/Calc.java'))); this.isDirty = false; return true; } }]; return ANYWAY; });
  assert.deepEqual([await view.run('safeDeleteSelected', calc), saved], [{ deleted: 1 }, [true]]);
});
test('a project that is closed in the meantime loses nothing', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'), close = () => { view.vscode.workspace.workspaceFolders = []; }, all = view.vscode.workspace.workspaceFolders;
  view.steps.push(BOTH, () => { close(); return ANYWAY; }); await view.run('safeDeleteSelected', calc); assert.match(view.refusals.at(-1)[1], /nothing was deleted\.\nThe project was closed/u);
  view.vscode.workspace.workspaceFolders = all; await fs.rm(view.at('test/demo/CalcTest.java')); await write(view, { 'src/app/Main.java': 'class Main { Object Calc; }\n' });
  view.answers.set('references', () => { close(); return []; }); view.steps.push(BOTH); await view.run('safeDeleteSelected', calc);
  assert.match(view.refusals.at(-1)[1], /The project was closed/u); assert.deepEqual([view.refusals.length, await exists(view.at('src/demo/Calc.java'))], [2, true]);
});
test('a search says why another change has to wait, and holds up nothing else', async t => {
  const view = await host(t), calc = view.row('src/demo/Calc.java'); let during;
  view.answers.set('references', async () => { during = [(await view.run('sourceRoots')).length, await view.run('copyFiles', calc), await view.run('rename', calc)]; return []; });
  await look(view, calc); assert.deepEqual([during, view.told, view.asked.map(form => form.title)], [[2, 1, undefined], ['Safe Delete is still looking for usages. Wait for it, or stop it in its notification.'], ['Safe Delete', 'Conflicts Detected']]);
});
test('more usages than the window takes are told', async t => {
  const view = await host(t); await write(view, { 'docs/many.md': '[n](../src/demo/notes.txt)\n'.repeat(400), 'docs/more.md': '[n](../src/demo/notes.txt)\n'.repeat(400) });
  await look(view, view.row('src/demo/notes.txt')); assert.deepEqual([view.asked[1].conflicts.length, view.told], [500, ['Conflicts Detected shows the first 500 of 800 usages.']]);
  // A file that is one long line, as scripts and data often are.
  await fs.rm(view.at('docs/more.md')); await write(view, { 'docs/many.md': '[' + ('"src/demo/notes.txt",' + ' '.repeat(20_000)).repeat(400) + '1]' }); view.steps.length = 0; view.steps.push(BOTH, ANYWAY); const start = Date.now();
  assert.deepEqual([await view.run('safeDeleteSelected', view.row('src/demo/notes.txt')), view.asked.at(-1).conflicts.length], [{ deleted: 1 }, 400]); assert.ok(Date.now() - start < 4000);
});

test('a file full of the name still shows the real path to what goes away', async t => {
  const view = await host(t); await write(view, { 'docs/big.md': 'notes.txt is here\n'.repeat(600) + '[n](../src/demo/notes.txt)\n' });
  await look(view, view.row('src/demo/notes.txt')); assert.deepEqual([view.asked[1].conflicts.length, rows(view)[0], view.told], [500, 'Unclassified big.md:601', ['Conflicts Detected shows the first 500 of 501 usages.']]);
});

test('what could not be searched is told before the deletion, and a link is never followed', async t => {
  const view = await host(t), away = await host(t); await fs.symlink(away.at('src'), view.at('docs/away'), 'junction');
  view.steps.push(BOTH, undefined); assert.equal(await view.run('safeDeleteSelected', view.row('src/demo/notes.txt')), undefined);
  assert.deepEqual([view.asked[1].kind, view.asked[1].title, view.asked[1].buttons[0].label, view.asked[1].text.split('\n').at(-1)], ['question', 'Safe Delete', 'Delete Anyway', "The link 'away' was not followed."]); assert.equal(await exists(view.at('src/demo/notes.txt')), true);
  // The link itself goes, and what it leads to stays.
  view.asked.length = 0; view.steps.push(BOTH, ANYWAY); assert.deepEqual(await view.run('safeDeleteSelected', directory(view, 'docs/away')), { deleted: 1 });
  assert.match(view.asked[1].text, /'away' is a link or stands behind one/u); assert.deepEqual([await exists(view.at('docs/away')), await exists(away.at('src/demo/Calc.java'))], [false, true]);
});

test('with a part of the project unseen every class is asked for, not only those whose name was read', async t => {
  const view = await host(t); await fs.rm(view.at('src/app/Main.java')); await fs.rm(view.at('test/demo/CalcTest.java')); await fs.symlink(view.at('src'), view.at('docs/again'), 'junction');
  await look(view, view.row('src/demo/Calc.java')); assert.deepEqual(view.requests.map(([kind]) => kind), ['references']);
});

test('a Java file outside of the sources is searched by the texts when the engine does not know it', async t => {
  const view = await host(t), sheet = view.row('src/resources/Sheet.java'); view.roots.push(uri(view.at('src/resources')));
  await write(view, { 'src/resources/Sheet.java': 'package made;\n\nclass Sheet { }\n', 'src/app/User.java': 'package app;\n\nimport made.Sheet;\n' }); view.answers.set('references', () => undefined);
  view.steps.push(BOTH, ANYWAY, undefined); assert.equal(await view.run('safeDeleteSelected', sheet), undefined);
  assert.deepEqual([view.asked.map(form => form.title), view.asked[2].text.split('\n').at(-1), view.refusals], [['Safe Delete', 'Conflicts Detected', 'Safe Delete'], "The Java engine doesn't know 'made.Sheet', so only the texts of the files were searched for it.", []]);
  assert.equal(await exists(view.at('src/resources/Sheet.java')), true);
});

test('the text of the editor is searched, and what goes away is saved first', async t => {
  const view = await host(t); await fs.rm(view.at('src/app/Main.java')); await fs.rm(view.at('test/demo/CalcTest.java')); const saved = [];
  const open = (file, text, save = async function () { saved.push(path.basename(file)); await fs.writeFile(view.at(file), text); this.isDirty = false; return true; }) => ({ uri: uri(view.at(file)), isDirty: true, version: 3, getText: () => text, save });
  view.vscode.workspace.textDocuments = [open('src/demo/Calc.java', CALC.replace('add', 'sum')), open('docs/readme.md', 'uses Calc\n')];
  await look(view, view.row('src/demo/Calc.java')); assert.deepEqual([rows(view), saved], [['Non-code usages readme.md:1'], ['Calc.java']]); assert.match(await view.read('src/demo/Calc.java'), /int sum/u);
  view.vscode.workspace.textDocuments = [open('src/demo/Calc.java', CALC, async () => false)];
  await look(view, view.row('src/demo/Calc.java')); assert.match(view.refusals.at(-1)[1], /'Calc\.java' could not be saved, so nothing was deleted/u); assert.equal(await exists(view.at('src/demo/Calc.java')), true);
});

test('the boxes are kept: one class shares them with the editor, everything else has its own', async t => {
  const view = await host(t), boxes = async row => { await look(view, row, ok({ checks: ['comments'] })); return view.asked[0].checks.map(item => item.checked); }, calc = view.row('src/demo/Calc.java'), demo = directory(view, 'src/demo'), notes = view.row('src/demo/notes.txt');
  view.kept.set('rocketbrain.java.refactoring', { rename: { comments: true }, safeDelete: { comments: false, texts: true } }); view.answers.set('references', () => []);
  await write(view, { 'docs/readme.md': 'demo/notes.txt demo.Calc\n' });
  assert.deepEqual(await boxes(calc), [false, true]); assert.deepEqual(view.kept.get('rocketbrain.java.refactoring'), { rename: { comments: true }, safeDelete: { comments: true, texts: false } });
  assert.deepEqual(await boxes(calc), [true, false]);
  assert.deepEqual([await boxes(demo), view.kept.get('rocketbrain.project.safeDelete')], [[true, true], { comments: true, texts: false }]);
  await look(view, notes, ok()); assert.deepEqual(view.kept.get('rocketbrain.project.safeDelete'), { comments: false, texts: false }, 'a box that was not there stays as it was');
  // Delete without its first box searches nothing and keeps nothing.
  view.steps.length = 0; view.asked.length = 0; view.requests.length = 0; view.steps.push(ok({ checks: ['comments'] })); assert.deepEqual(await view.run('delete', notes), { deleted: 1 });
  assert.deepEqual([view.asked[0].checks.map(item => [item.id, item.checked]), view.kept.get('rocketbrain.project.safeDelete').comments, view.requests], [[['safe', true], ['comments', false]], false, []]);
});

test('the Database mode searches the texts of its files without the Java engine', async t => {
  const view = await host(t, { mode: 'database' }); await write(view, { 'sql/make.sql': 'select 1;\n', 'sql/all.sql': '@make.sql\n-- make.sql first\n' });
  await look(view, { ...view.row('sql/make.sql'), contextValue: 'rocketbrain.dbFiles.file' }, ok({ checks: ['comments'] }));
  assert.deepEqual([view.asked[0].label, rows(view), view.requests], ['Search for usages and delete file "make.sql"?', ['Unclassified all.sql:1', 'Non-code usages all.sql:2'], []]);
  await look(view, view.row('src/demo/Calc.java'), ok()); assert.deepEqual([rows(view), view.requests], [['Usage in import Main.java:3', 'Class static member access Main.java:5', 'Class static member access CalcTest.java:6'], []]);
});

test('Refactor in the Find window goes on with a folder as a folder', async t => {
  const view = await host(t); view.answers.set('references', () => []); view.steps.push(BOTH, { action: 'find', checks: [] }); await view.run('safeDeleteSelected', directory(view, 'src/demo'));
  const [, shown] = view.ran.map(([, usages]) => usages); assert.deepEqual([shown.name, shown.detail, shown.places.map(place => [path.basename(place.uri), place.line, place.type, place.nonCode])], ['demo', undefined, [['Main.java', 3, 'Usage in import', undefined], ['Main.java', 5, 'Class static member access', undefined], ['CalcTest.java', 6, 'Class static member access', undefined]]]);
  assert.deepEqual(await view.run('safeDelete', ...shown.actions.find(action => action.label === 'Refactor').args), { deleted: 1 }); assert.deepEqual([view.asked.length, await exists(view.at('src/demo'))], [2, false]);
});
