'use strict';

// What a new name of a row of the Project window changes outside of code (src/project-rename.js, src/project-files-vscode.js).

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { leadsTo, pathAt, placeOfName, without } = require('../src/project-rename');
const { renameForm } = require('../src/project-files');
const { CALC, host, ok, rangeAt, uri } = require('./project-files-fixture');

const at = path.resolve('sample'), file = path.join(at, 'web', 'logo.png'), roots = [at, path.join(at, 'web')];
const place = (text, from = 'web/page.html', more = {}, name = 'logo.png') => { const start = text.indexOf(name); return placeOfName(text, { start, end: start + name.length }, { from: path.join(at, from), file, roots, isJava: /\.java$/u.test(from), ...more }); };

test('a path that leads to the file is told from a word that is only the same', () => {
  assert.deepEqual(['<img src="logo.png">', '<img src=\'./logo.png?v=2\'>', '<a href="/web/logo.png#top">', 'url(logo.png)', 'icon=logo.png', '![](logo.png)'].map(text => place(text)), Array(6).fill('path'));
  assert.deepEqual([place('image: "../web/logo.png"', 'conf/app.yml'), place('image=classpath:logo.png', 'conf/app.properties'), place('String s = "C:\\\\x\\\\logo.png";', 'src/A.java'), place('load("/logo.png")', 'src/A.java')], ['path', 'path', 'word', 'path']);
  assert.deepEqual([place('see logo.png.'), place('see logo.png', 'docs/readme.md', { roots: [at] }), place('// see logo.png', 'src/A.java')], ['word', undefined, 'word'], 'a sentence');
  assert.deepEqual([place('"logo.png.bak"'), place('"https://example.test/logo.png"'), place('"${base}/logo.png"'), place('"other/logo.png"')], Array(4).fill(undefined));
  assert.deepEqual([pathAt('"a\\\\b\\\\c.txt"', 7, 12), leadsTo('my%20logo.png', { from: path.join(at, 'web/x.html'), file: path.join(at, 'web', 'my logo.png'), roots })], [{ path: 'a/b/c.txt', isMarked: true }, true]);
});

test('a folder is meant only where a path leads to it or goes on below it', () => {
  const folder = { file: path.join(at, 'web'), isFolder: true, roots: [at] };
  assert.deepEqual([place('<img src="web/logo.png">', 'index.html', folder, 'web'), place('open the web', 'index.html', folder, 'web'), place('// the web is wide', 'src/A.java', folder, 'web'), place('"other/web/x"', 'index.html', folder, 'web'), place('open("web")', 'src/A.java', folder, 'web')], ['path', undefined, undefined, undefined, 'word']);
});

test('an edit goes away with the place that was left out', () => {
  const range = (line, from, to) => ({ start: { line, character: from }, end: { line, character: to } });
  assert.deepEqual(without([{ range: range(1, 2, 6) }, { range: range(1, 6, 9) }, { range: range(2, 2, 6) }], [range(1, 3, 6)]), [{ range: range(1, 6, 9) }, { range: range(2, 2, 6) }]);
});

test('the boxes start as in the original, and stay as they were chosen', () => {
  const boxes = (target, more) => Object.fromEntries(renameForm(target, 'x', more).checks.map(({ id, checked, off }) => [id, off ? 'off' : checked])), scopes = [{ id: 'project', label: 'Project Files' }];
  const type = { kind: 'type', word: 'class', name: 'Calc', packageName: 'demo' };
  assert.deepEqual(boxes(type, { scopes }), { comments: false, occurrences: true, tests: 'off', inheritors: 'off', variables: 'off' });
  assert.deepEqual([boxes({ kind: 'package', word: 'package', name: 'demo', packageName: 'demo' }, { scopes }), boxes({ kind: 'file', word: 'file', name: 'a.txt' }, { scopes })], [{ comments: false, occurrences: true }, { references: true, comments: true }]);
  assert.deepEqual([boxes(type, { scopes, kept: { comments: true, occurrences: false } }).comments, renameForm(type, 'x').preview, renameForm(type, 'x', { scopes }).preview, boxes(type).comments], [true, 'off', 'on', 'off']);
});

/** The searches of the desktop build over the files of the fixture. */
function searches(view, { scope = () => true } = {}) {
  const shown = [], asked = [];
  const words = async (title, word, from, options) => {
    asked.push([word, options]); const found = [];
    for (const name of await fs.readdir(view.root, { recursive: true })) {
      const file = path.join(view.root, name), isJava = name.endsWith('.java'); if (!(await fs.stat(file)).isFile() || !(isJava ? options.comments : options.texts)) continue;
      const text = await fs.readFile(file, 'utf8'); let from = -1;
      while ((from = text.indexOf(word, from + 1)) >= 0) if (!isJava || /["/*]/u.test(text.slice(text.lastIndexOf('\n', from) + 1, from))) found.push({ uri: uri(file), range: rangeAt(text, word, from) });
    }
    return found;
  };
  const files = { words, scopes: async () => [{ id: 'project', label: 'Project Files' }, { id: 'tests', label: 'Project Test Files' }], filesOf: async () => scope, preview: async (request, apply) => { shown.push({ ...request, apply }); } };
  return { shown, asked, windows: { files } };
}
const pointOf = ({ uri: file, range }) => ({ uri: file.toString(), line: range.start.line + 1, column: range.start.character + 1, endLine: range.end.line + 1, endColumn: range.end.character + 1 });

test('Rename File changes the paths that lead to the file, and shows the words first', async t => {
  const view = await host(t), look = searches(view); view.java.refactoringWindows = look.windows;
  await fs.writeFile(view.at('docs/readme.md'), '[notes](../src/demo/notes.txt)\n'); view.steps.push(ok({ name: 'plan.txt', checks: ['references', 'comments'] }));
  assert.deepEqual(await view.run('renameFile', view.row('src/demo/notes.txt')), { renamed: 1, files: 1, folder: view.root });
  assert.deepEqual([await view.read('docs/readme.md'), await view.read('src/demo/plan.txt'), look.shown], ['[notes](../src/demo/plan.txt)\n', 'notes\n', []]);
  // A word in a comment is no path: it is shown, and stays when it is left out.
  view.vscode.workspace.textDocuments = []; await fs.writeFile(view.at('src/app/Main.java'), 'class Main { /* plan.txt */ String s = "demo/plan.txt"; } // plan.txt\n');
  view.steps.push(ok({ name: 'last.txt', checks: ['references', 'comments'] })); await view.run('renameFile', view.row('src/demo/plan.txt'));
  const [{ caption, code, words, apply }] = look.shown; assert.deepEqual([caption, code.length, words.length, await view.read('src/demo/plan.txt')], ['File to be renamed to last.txt', 2, 2, 'notes\n']);
  await apply([pointOf(words[1])]); assert.equal(await view.read('src/app/Main.java'), 'class Main { /* last.txt */ String s = "demo/last.txt"; } // plan.txt\n'); assert.equal(await view.read('docs/readme.md'), '[notes](../src/demo/last.txt)\n');
  view.vscode.workspace.textDocuments = []; view.steps.push(ok({ name: 'none.txt', checks: [] })); await view.run('renameFile', view.row('src/demo/last.txt')); assert.equal(await view.read('docs/readme.md'), '[notes](../src/demo/last.txt)\n', 'nothing was to be searched');
  assert.deepEqual(view.kept.get('rocketbrain.project.rename'), { file: { references: false, comments: false } });
});

test('Rename of a class looks for its whole name in other files, keeps to the scope and shows a preview when asked', async t => {
  const view = await host(t), look = searches(view, { scope: file => !file.fsPath.includes('app') }); view.java.refactoringWindows = look.windows; await fs.writeFile(view.at('docs/readme.md'), 'Calc is demo.Calc\n');
  view.answers.set('textDocument/rename', () => ({ documentChanges: [{ textDocument: { uri: view.link('src/demo/Calc.java') }, edits: [{ range: rangeAt(CALC, 'Calc'), newText: 'Sums' }] }, { textDocument: { uri: view.link('src/app/Main.java') }, edits: [{ range: { start: { line: 2, character: 12 }, end: { line: 2, character: 16 } }, newText: 'Sums' }] }] }));
  view.steps.push(ok({ name: 'Sums', checks: ['occurrences'], scope: 'tests' })); await view.run('rename', view.row('src/demo/Calc.java'));
  const [{ caption, detail, code, words, apply }] = look.shown; assert.deepEqual([look.asked, caption, detail, code, words.map(item => item.range.start.character)], [[['demo.Calc', { texts: true }]], 'Class to be renamed to Sums', 'of demo', [], [8]]);
  await apply(); assert.deepEqual([await view.read('docs/readme.md'), await view.read('src/demo/Sums.java')], ['Calc is demo.Sums\n', CALC.replace('Calc', 'Sums')]); assert.match(await view.read('src/app/Main.java'), /import demo\.Calc/u, 'outside the scope');
  // Preview is shown without a word too, and a name that was given meanwhile is told.
  view.vscode.workspace.textDocuments = [];
  view.answers.set('textDocument/rename', () => ({ documentChanges: [{ textDocument: { uri: view.link('src/demo/Sums.java') }, edits: [{ range: rangeAt(CALC, 'Calc'), newText: 'More' }] }] }));
  view.steps.push(ok({ name: 'More', action: 'preview' })); await view.run('rename', view.row('src/demo/Sums.java')); assert.equal(look.shown.length, 2); await fs.writeFile(view.at('src/demo/More.java'), '');
  await look.shown[1].apply(); assert.deepEqual(view.refusals, [['Cannot Rename', "'More.java' is already there."]]);
});

test('a comment between two usages changes too when the engine answers with one piece for the file', async t => {
  const view = await host(t), look = searches(view); view.java.refactoringWindows = look.windows;
  const main = 'package app;\r\n\r\nimport demo.Calc;\r\n\r\n// uses one Calc\r\nclass Main { int x = Calc.add(1, 2); }\r\n'; await fs.writeFile(view.at('src/app/Main.java'), main);
  // From the import to the last usage, with the line ends of the engine.
  const from = { line: 2, character: 12 }, to = { line: 5, character: 25 }, piece = 'Sums;\n\n// uses one Calc\nclass Main { int x = Sums';
  view.answers.set('textDocument/rename', () => ({ documentChanges: [{ textDocument: { uri: view.link('src/demo/Calc.java') }, edits: [{ range: rangeAt(CALC, 'Calc'), newText: 'Sums' }] }, { textDocument: { uri: view.link('src/app/Main.java') }, edits: [{ range: { start: from, end: to }, newText: piece }] }] }));
  view.steps.push(ok({ name: 'Sums', checks: ['comments'] })); await view.run('rename', view.row('src/demo/Calc.java'));
  const [{ code, words, apply }] = look.shown; assert.deepEqual([code.map(({ range }) => [range.start.line, range.start.character, range.end.character]), words.map(({ range }) => [range.start.line, range.start.character])], [[[2, 12, 16], [5, 21, 25]], [[4, 12]]]);
  // One place alone can stay as it is.
  await apply([pointOf(code[1])]); assert.equal(await view.read('src/app/Main.java'), main.replace('demo.Calc', 'demo.Sums').replace('one Calc', 'one Sums'));
});

test('a search that is stopped changes nothing', async t => {
  const view = await host(t); view.java.refactoringWindows = { files: { ...searches(view).windows.files, words: async () => undefined } };
  view.steps.push(ok({ name: 'plan.txt', checks: ['references'] })); assert.equal(await view.run('renameFile', view.row('src/demo/notes.txt')), undefined); assert.equal(await view.read('src/demo/notes.txt'), 'notes\n');
});
