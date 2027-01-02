'use strict';

// Find in Files, Replace in Files and the Find tool window (desktop/workbench/rocketbrainFindWindow.ts and rocketbrainFindConnect.ts).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { findBundle, openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), options = { skip: runtime.skip };
const files = {
  'src/demo/Calc.java': 'package demo;\n\npublic class Calc {\n    static int add(int a, int b) { return a + b; }\n    static int twice(int a) { return a * 3; }\n    static String label(int a) { return "n" + a; }\n}\n',
  'src/demo/notes.txt': 'first\nsecond\n',
  'test/demo/CalcTest.java': 'package demo;\n\npublic class CalcTest {\n    int one() { return Calc.add(1, 2) + Calc.twice(2); }\n    // Calc in a comment\n    String name = "Calc";\n}\n',
};
const project = '/work/ps-tests', at = name => `${project}/${name}`;
const groups = { [at('src/demo/Calc.java')]: { module: 'ps-tests', package: 'demo', test: false }, [at('test/demo/CalcTest.java')]: { module: 'ps-tests', package: 'demo', test: true } };
const scopes = [{ id: 'all', label: 'All Places', off: true }, { id: 'project', label: 'Project Files' }, { id: 'tests', label: 'Project Test Files' }, { id: 'previous', label: 'Files in previous search result' }, { id: 'changes', label: 'All Changed Files', group: 'Local Changes' }];
const answers = { 'rocketbrain.project.findModules': [{ name: 'ps-tests' }], 'rocketbrain.project.findScopes': scopes, 'rocketbrain.project.findGroups': groups,
  'rocketbrain.project.findScope': { byId: { tests: { folders: [at('test')] }, 'module:ps-tests': { folders: [at('src')] }, changes: { filter: true }, 'changes?': [at('src/demo/Calc.java')] } } };

async function open(t, more = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), view = await openFind(page, { files, answers, project, ...more });
  const settled = async () => { await page.waitForTimeout(230); await page.waitForFunction(() => !/^Searching/.test(document.querySelector('.rb-fd-empty')?.textContent ?? '')); };
  return { ...view, page, dialog: page.locator('.rb-fd'), settled, count: () => page.locator('.rb-fd-count').textContent(),
    rows: () => page.locator('.rb-fd-row').evaluateAll(list => list.map(row => `${row.querySelector('.rb-fd-code').textContent} | ${row.querySelector('.rb-fd-at').textContent}`)),
    search: page.getByRole('textbox', { name: 'Search', exact: true }), async type(text) { await this.search.fill(text); await settled(); }, pick: text => page.locator('.rb-tool-window-context-menu').getByText(text, { exact: true }).click(),
    lines: () => page.locator('.rb-fw [role=treeitem]').evaluateAll(list => list.map(row => `${'  '.repeat(Number(row.getAttribute('aria-level')) - 1)}${row.textContent.trim()}${row.getAttribute('aria-selected') === 'true' ? ' ◀' : ''}`)),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('Find in Files shows the matching lines, the file of the chosen one and opens it', options, async t => {
  const view = await open(t), { page, dialog } = view;
  await view.run('findInFilesDialog');
  const box = await dialog.boundingBox(); assert.deepEqual([box.width, box.height], [630, 578]);
  await view.type('calc'); await view.shot('find-calc');
  assert.equal(await view.count(), '6 matches in 2 files');
  assert.deepEqual(await view.rows(), ['public class Calc { | Calc.java 3', 'public class CalcTest { | CalcTest.java 3', 'int one() { return Calc.add(1, 2) + Calc.twice(2); } | CalcTest.java 4', '// Calc in a comment | CalcTest.java 5', 'String name = "Calc"; | CalcTest.java 6']);
  assert.deepEqual(await page.locator('.rb-fd-kind').allTextContents(), ['In Project', 'Module', 'Directory', 'Scope']);
  assert.equal(await page.locator('.rb-fd-file').textContent(), 'Calc.javasrc/demo');
  assert.equal(await page.locator('.rb-fd-preview .rb-fd-here').textContent(), 'Calc');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.rb-fd-row[aria-selected=true] .rb-fd-at').textContent(), 'CalcTest.java 4');
  assert.equal(await page.locator('.rb-fd-preview .rb-fd-there').count(), 4);
  await page.keyboard.press('Enter'); await page.waitForTimeout(30);
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(view.calls.at(-1), ['open', at('test/demo/CalcTest.java'), 4, 24, false, null]);
  assert.deepEqual(await page.evaluate(() => editors), { made: 1, held: 0 }, 'one preview for all files, and nothing of it is left');
});

test('The icons keep their font and a folder opened with a capital drive letter gives short paths', options, async t => {
  const own = '/d:/work/ps-tests', view = await open(t, { project: own, folder: '/D:/work/ps-tests', answers: { ...answers, 'rocketbrain.project.findGroups': {} } }), { page } = view;
  await view.run('replaceInFilesDialog'); await view.type('calc');
  const fonts = await page.locator('.rb-fd .codicon').evaluateAll(list => list.map(item => getComputedStyle(item).fontFamily));
  assert.ok(fonts.length > 8); assert.deepEqual([...new Set(fonts)], ['codicon']);
  assert.equal(await page.locator('.rb-fd-file').textContent(), 'Calc.javasrc/demo');
});

test('A search made in one mode does not leave its place and mask to the other', options, async t => {
  const view = await open(t, { mode: 'database' }), { page } = view, chosen = () => page.locator('.rb-fd-kind[aria-pressed=true], .rb-fd-kind[aria-checked=true]').allTextContents();
  await view.run('findInFilesDialog'); await view.type('calc'); assert.deepEqual(await chosen(), ['Scope']); await page.keyboard.press('Escape');
  await page.evaluate(() => { window.mode = 'java'; });
  await view.run('findInFilesDialog'); await view.type('calc'); assert.deepEqual(await chosen(), ['In Project']);
  assert.equal(await page.getByRole('textbox', { name: 'File mask pattern' }).inputValue(), '*.java');
});

test('The options, the mask, the filter and the places narrow the search', options, async t => {
  const view = await open(t), { page } = view, last = () => page.evaluate(() => searches.at(-1)), empty = page.locator('.rb-fd-empty'), mask = page.getByRole('textbox', { name: 'File mask pattern' }), choice = page.locator('.rb-fd-choice');
  await view.run('findInFilesDialog'); await view.type('calc');
  await page.keyboard.press('Alt+w'); await view.settled(); assert.equal(await view.count(), '5 matches in 2 files');
  await page.keyboard.press('Alt+c'); await view.settled(); assert.deepEqual(await empty.locator('> div').allTextContents(), ['Nothing found', 'Search options used: Match case, Words', 'Clear optionsAlt+Shift+Backspace']);
  await view.shot('find-none');
  await page.keyboard.press('Alt+Shift+Backspace'); await view.settled(); assert.equal(await view.count(), '6 matches in 2 files');
  await page.keyboard.press('Alt+x'); await view.type('calc('); assert.match(await empty.locator('> div').first().textContent(), /^"calc\(" is not a valid pattern: /); await view.shot('find-regex');
  await view.type('Calc\\.(add|twice)'); assert.equal(await view.count(), '2 matches in 1 file'); await page.keyboard.press('Alt+x'); await view.type('calc');
  await page.getByRole('checkbox', { name: 'File mask', exact: true }).check(); await mask.fill('*.java, !*Test.java'); await view.settled();
  assert.equal(await view.count(), '1 match in 1 file'); assert.deepEqual([(await last()).includePattern, (await last()).excludePattern], [{ '**/*.java': true }, { '**/*Test.java': true, '**/.idea': true, '**/*.iml': true, '**/*.ipr': true, '**/*.iws': true }]);
  await mask.fill('{a}'); await view.settled(); assert.match(await empty.textContent(), /^A file mask is a list/);
  await page.getByRole('checkbox', { name: 'File mask', exact: true }).uncheck();
  await page.keyboard.press('Control+Alt+f'); await view.pick('In Comments'); await view.settled(); assert.deepEqual(await view.rows(), ['// Calc in a comment | CalcTest.java 5']);
  await page.getByRole('button', { name: 'Filter Search Results' }).click(); await view.pick('Except Comments and String Literals'); await view.settled(); assert.equal(await view.count(), '4 matches in 2 files');
  await page.getByRole('button', { name: 'Filter Search Results' }).click(); await view.pick('Anywhere'); await view.search.focus();
  await page.keyboard.press('Alt+m'); await view.settled(); assert.equal(await view.count(), '1 match in 1 file'); assert.equal(await choice.textContent(), 'ps-tests');
  await page.keyboard.press('Alt+s'); await view.settled(); assert.equal(await choice.textContent(), 'Project Files');
  await choice.click(); await view.shot('find-scopes'); await view.pick('Project Test Files'); await view.settled(); assert.equal(await view.count(), '5 matches in 1 file');
  await choice.click(); await view.pick('All Changed Files'); await view.settled(); assert.equal(await view.count(), '1 match in 1 file'); await view.search.focus();
  const directory = page.getByRole('textbox', { name: 'Directory' });
  await page.keyboard.press('Alt+d'); await directory.fill(at('test')); await view.settled(); assert.equal(await view.count(), '5 matches in 1 file'); await view.shot('find-dir');
  await page.keyboard.press('Alt+y'); await view.settled(); assert.match(await empty.textContent(), /^Nothing found/);
  await directory.fill('/work/none'); await view.settled(); assert.match(await empty.textContent(), /^There is no directory \/work\/none/); assert.equal(await page.locator('.rb-fd-folder.rb-fd-bad').count(), 1);
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => document.activeElement.className), 'monaco-list');
});

test('A scope of files has those files only, also when another file beside them is open', options, async t => {
  const view = await open(t, { answers: { ...answers, 'rocketbrain.project.findScope': { byId: { changes: { files: [at('src/demo/notes.txt')] } } } } }), choice = view.page.locator('.rb-fd-choice').first();
  await view.page.evaluate(path => { window.opened = [path]; }, at('src/demo/Calc.java')); await view.run('findInFilesDialog', { text: 'e' }); await view.settled();
  await view.page.keyboard.press('Alt+s'); await choice.click(); await view.pick('All Changed Files'); await view.settled(); assert.deepEqual(await view.rows(), ['second | notes.txt 2']);
});

test('The scope and the module that were chosen are there when the window opens again', options, async t => {
  const view = await open(t), choice = view.page.locator('.rb-fd-choice').first(); await view.run('findInFilesDialog', { text: 'calc' }); await view.settled();
  await view.page.keyboard.press('Alt+s'); await choice.click(); await view.pick('Project Test Files'); await view.settled(); const count = await view.count(); await view.page.keyboard.press('Escape'); await view.dialog.waitFor({ state: 'detached' });
  await view.run('findInFilesDialog'); await view.settled(); assert.deepEqual([await choice.textContent(), await view.count()], ['Project Test Files', count]);
  await view.page.keyboard.press('Alt+m'); await view.settled(); const module = await choice.textContent(); await view.page.keyboard.press('Escape'); await view.dialog.waitFor({ state: 'detached' });
  await view.run('findInFilesDialog'); await view.settled(); assert.equal(await choice.textContent(), module);
});

test('Replace changes one place or all of them, and keeps the rest at its lines', options, async t => {
  const view = await open(t), { page, dialog } = view, text = name => page.evaluate(file => texts.get(file).text, at(name)), replacing = page.getByRole('textbox', { name: 'Replace', exact: true }), question = page.locator('.rb-dialog-backdrop');
  await view.run('replaceInFilesDialog', { text: 'calc', directory: at('test') }); await view.settled();
  assert.deepEqual([(await dialog.boundingBox()).height, await page.getByRole('textbox', { name: 'Directory' }).inputValue()], [646, at('test')]);
  await replacing.fill('Sum'); await view.shot('replace-dir');
  await page.keyboard.press('Alt+Enter'); await page.waitForTimeout(60);
  assert.match(await text('test/demo/CalcTest.java'), /public class SumTest \{/); assert.equal(await view.count(), '4 matches in 1 file');
  await page.locator('.rb-fd-row').first().click(); await replacing.focus(); await page.keyboard.press('Alt+Enter'); await page.waitForTimeout(60);
  assert.match(await text('test/demo/CalcTest.java'), /return Sum\.add\(1, 2\) \+ Calc\.twice/); assert.deepEqual((await view.rows())[0], 'int one() { return Sum.add(1, 2) + Calc.twice(2); } | CalcTest.java 4');
  await page.keyboard.press('Alt+Shift+Enter'); await question.waitFor(); await view.shot('replace-all');
  assert.match(await question.textContent(), /Replace 3 occurrences of 'calc' in 1 file with 'Sum'\?/);
  await question.getByRole('button', { name: 'Replace All' }).click(); await page.waitForTimeout(60);
  assert.doesNotMatch(await text('test/demo/CalcTest.java'), /calc/i); assert.match(await text('src/demo/Calc.java'), /class Calc/); assert.equal(await dialog.count(), 0);
});

test('The Find tool window groups the occurrences, moves between them and leaves some out', options, async t => {
  const view = await open(t), { page } = view, has = async part => (await view.lines()).some(line => line.includes(part));
  await view.run('findInFilesDialog'); await view.type('calc'); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(80); await view.shot('find-window');
  assert.deepEqual(await page.locator('.rb-terminal-tab-label').allTextContents(), ["Occurrences of 'calc'"]);
  assert.deepEqual(await view.lines(), ['Targets', "  Occurrences of 'calc' in Project", 'Found occurrences in Project5 results', '  Unclassified5 results', '    ps-tests5 results', '      demo5 results', '        Calc.java1 result', '          3 public class Calc { ◀', '        CalcTest.java4 results']);
  await page.keyboard.press('Control+Alt+ArrowDown'); await page.waitForTimeout(30);
  assert.ok(await has('3 public class CalcTest { ◀')); assert.deepEqual(view.calls.at(-1), ['open', at('test/demo/CalcTest.java'), 3, 14, true, null]);
  await page.keyboard.press('Control+l'); assert.equal((await view.lines()).filter(line => line.includes('4 int one()')).length, 2); await page.keyboard.press('Control+l');
  await page.keyboard.press('Delete'); assert.equal(await page.locator('.rb-fd-out').count(), 1);
  await page.keyboard.press('Control+x'); assert.ok(await has('Found occurrences in Project4 results')); assert.ok((await view.lines()).some(line => line.includes('4 int one()') && line.endsWith('◀')));
  await page.keyboard.press('Control+Alt+d'); assert.ok(await has('test/demo3 results')); await page.keyboard.press('Control+Alt+p'); assert.equal(await has('test/demo3 results'), false);
  await page.keyboard.press('Control+F5'); await page.waitForTimeout(60); assert.ok(await has('Found occurrences in Project5 results'));
  await page.getByRole('button', { name: 'Preview Source' }).click(); assert.equal(await page.locator('.rb-fw-right').isVisible(), false); await page.getByRole('button', { name: 'Preview Source' }).click();
  await page.getByRole('button', { name: 'Settings…' }).click(); assert.equal(await view.search.inputValue(), 'calc');
  await page.getByRole('checkbox', { name: 'Open results in new tab' }).check(); await view.type('twice'); await view.search.focus(); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(60);
  assert.deepEqual(await page.locator('.rb-terminal-tab-label').allTextContents(), ["Occurrences of 'calc'", "Occurrences of 'twice'"]);
  await page.getByRole('button', { name: 'Close Tab' }).last().click(); assert.equal(await page.locator('.rb-terminal-tab').count(), 1);
  await view.run('findWindow.show', { text: 'TWICE', mask: '*.java, *.sql' }); await page.waitForTimeout(60); assert.ok((await page.locator('.rb-terminal-tab-label').allTextContents()).includes("Occurrences of 'TWICE'")); assert.ok(await has('Found occurrences in Project2 results'));
});

test('The settings files of the project stay out of the results until they are asked for', options, async t => {
  const view = await open(t, { files: { ...files, '.idea/workspace.xml': '<project>\n  <component name="Calc" />\n</project>\n', 'ps-tests.iml': '<module Calc="1" />\n' } }), { page } = view, note = page.locator('.rb-fw-note'), has = async part => (await view.lines()).some(line => line.includes(part));
  await view.run('findInFilesDialog'); await view.type('component'); assert.equal((await view.rows()).length, 0, 'the popup only leaves them out'); assert.equal(await page.locator('.rb-fd-empty').textContent(), 'Nothing found');
  await view.type('Calc'); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(80); await view.shot('find-note');
  assert.ok(await has('Found occurrences in Project5 results')); assert.equal(await note.isVisible(), true);
  await note.getByRole('button', { name: 'Include them' }).click(); await page.waitForTimeout(80);
  assert.ok(await has('Found occurrences in Project7 results')); assert.ok(await has('workspace.xml')); assert.equal(await note.isVisible(), false);
  await view.run('findWindow.show', { text: 'twice' }); await page.waitForTimeout(80); assert.equal(await note.isVisible(), false, 'no settings file holds this text');
  await view.run('findWindow.show', { text: 'Calc', mask: '*.java' }); await page.waitForTimeout(80); assert.equal(await note.isVisible(), false, 'the mask leaves them out already');
  await view.run('findInFilesDialog', { directory: at('.idea') }); await view.type('component'); assert.equal((await view.rows()).length, 1, 'their own folder can be searched');
});

test('the usages of a safe delete have their own buttons', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java'), places = [{ uri, line: 4, column: 24, endLine: 4, endColumn: 28, type: 'Java reference' }];
  const buttons = () => page.locator('.rb-fw-foot button').allTextContents(), tabs = () => page.locator('.rb-terminal-tab-label').allTextContents();
  await view.run('findUsagesWindow', { id: 'conflicts-1', title: 'Conflicts', caption: '', heading: 'Conflicts', name: 'Calc', where: 'Project Files', places, actions: [{ label: 'Cancel' }] }, true); await page.waitForTimeout(60);
  assert.deepEqual((await view.lines()).slice(0, 2), ['Conflicts1 result', '  Java reference1 result']); assert.deepEqual(await buttons(), ['Cancel']);
  assert.deepEqual([await page.getByRole('button', { name: 'Rerun', exact: true }).count(), await page.getByRole('button', { name: 'Settings…' }).count()], [0, 0]);
  await view.run('findUsagesWindow', { id: 'safe-delete-1', title: 'Safe Delete Conflicts', caption: 'To be deleted', heading: 'Code that still uses it', name: 'Calc', detail: 'of demo', where: 'Project Files', places,
    actions: [{ label: 'Rerun Safe Delete', again: true, command: 'x.safeDelete', args: [{ id: '1', action: 'rerun' }] }, { label: 'Refactor', command: 'x.safeDelete', args: [{ id: '1', action: 'refactor' }] }, { label: 'Cancel' }] }, true); await page.waitForTimeout(60);
  await view.shot('safe-delete-window');
  assert.deepEqual((await view.lines()).slice(0, 3), ['To be deleted', '  Calcof demo', 'Code that still uses it1 result']); assert.deepEqual(await buttons(), ['Rerun Safe Delete', 'Refactor', 'Cancel']);
  const before = view.calls.length; await page.keyboard.press('Control+F5'); await page.waitForTimeout(30); assert.equal(view.calls.length, before, 'Rerun is the button below');
  assert.deepEqual(await tabs(), ['Conflicts', 'Safe Delete Conflicts']);
  await page.getByRole('button', { name: 'Settings…' }).click(); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'x.safeDelete', { id: '1', action: 'rerun' }]);
  assert.deepEqual(await tabs(), ['Conflicts']); const count = view.calls.length; await page.getByRole('button', { name: 'Cancel' }).click(); await page.waitForTimeout(30); assert.deepEqual([await tabs(), view.calls.slice(count)], [[], [['hide']]], 'Cancel runs nothing, and the window goes away with its last tab');
});

test('the preview of a refactoring names every declaration and hands the excluded places to Refactor', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java'), place = (line, column) => ({ uri, line, column, endLine: line, endColumn: column + 4, type: 'Unclassified' });
  const usages = { id: 'refactoring-preview', title: 'Refactoring Preview', caption: 'Method to be renamed to both', name: 'twice(int)', detail: 'of demo.Calc', also: [{ name: 'twice(int)', detail: 'of demo.Below' }], where: 'Project Files', heading: 'References in code', places: [place(4, 24), place(5, 3)],
    actions: [{ label: 'Refactor', command: 'x.apply', args: ['3'] }, { label: 'Cancel' }] }, refactor = () => page.getByRole('button', { name: 'Refactor', exact: true }).click();
  await view.run('findUsagesWindow', usages, true); await page.waitForTimeout(60);
  assert.deepEqual((await view.lines()).slice(0, 3), ['Method to be renamed to both', '  twice(int)of demo.Calc', '  twice(int)of demo.Below']);
  await refactor(); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'x.apply', '3'], 'nothing was excluded');
  await view.run('findUsagesWindow', usages, true); await page.waitForTimeout(60); await page.keyboard.press('Delete'); await page.waitForTimeout(30);
  await refactor(); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'x.apply', '3', [{ uri, line: 4, column: 24, endLine: 4, endColumn: 28 }]]);
  const sql = { ...usages, id: 'sqlite-rename', closed: 'x.discard' };
  await view.run('findUsagesWindow', sql, true); await page.waitForTimeout(60);
  await page.keyboard.press('Control+x'); await page.waitForTimeout(30);
  await refactor(); await page.waitForTimeout(30);
  assert.deepEqual(view.calls.at(-1), ['run', 'x.apply', '3', [{ uri, line: 4, column: 24, endLine: 4, endColumn: 28 }]]);
  assert.equal(view.calls.some(call => call[1] === 'x.discard'), false);
  for (const name of ['Cancel', 'Close Tab']) {
    await view.run('findUsagesWindow', sql, true); await page.waitForTimeout(60);
    await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(30);
    assert.deepEqual(view.calls.slice(-2), [['run', 'x.discard', { id: 'sqlite-rename' }], ['hide']]);
  }
});

test('the statement of a rename has a box and a console above the buttons, and the state of the box goes with Refactor', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java'), place = { uri, line: 4, column: 24, endLine: 4, endColumn: 28, type: 'Usage in Routines' };
  const usages = { id: 'rename:1', title: 'Refactoring Preview', caption: 'Table to be renamed to rack', name: 'shelf', where: 'Project Files', heading: 'Usages in Project Files', places: [place], closed: 'x.discard',
    actions: [{ label: 'Execute SQL Script', check: 'run', checked: true }, { label: 'Open in Console', side: true, keep: true, clears: 'run', command: 'x.console', args: ['1'] }, { label: 'Refactor', command: 'x.apply', args: ['1'] }, { label: 'Cancel' }] };
  await view.run('findUsagesWindow', usages, true); await page.waitForTimeout(60); await view.shot('rename-server');
  const box = page.getByRole('checkbox', { name: 'Execute SQL Script' }), above = page.locator('.rb-fw-above:visible'), press = async name => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(30); };
  assert.equal(await box.isChecked(), true); assert.deepEqual(await page.locator('.rb-fw-foot:visible button').allTextContents(), ['Refactor', 'Cancel']); assert.deepEqual(await above.locator('button').allTextContents(), ['Open in Console']);
  const [row, buttons, side] = await Promise.all([above, page.locator('.rb-fw-foot:visible'), above.locator('button')].map(item => item.boundingBox())); assert.ok(row.y + row.height <= buttons.y + 1, 'above the buttons'); assert.ok(row.x + row.width - (side.x + side.width) <= 16, 'at the right');
  // The console takes the statement: it is not to run a second time.
  await press('Open in Console'); assert.deepEqual(view.calls.at(-1), ['run', 'x.console', '1', [], { run: true }]); assert.equal(await box.isChecked(), false);
  await press('Refactor'); assert.deepEqual(view.calls.findLast(call => call[1] === 'x.apply'), ['run', 'x.apply', '1', [], { run: false }]);
  await view.run('findUsagesWindow', usages, true); await page.waitForTimeout(60); assert.equal(await box.isChecked(), true); await press('Refactor'); assert.deepEqual(view.calls.findLast(call => call[1] === 'x.apply'), ['run', 'x.apply', '1', [], { run: true }]);
  // A search that brings none has no such row.
  const { actions } = usages; await view.run('findUsagesWindow', { ...usages, actions: actions.slice(2) }, true); await page.waitForTimeout(60); assert.equal(await above.count(), 0);
  await press('Refactor'); assert.deepEqual(view.calls.findLast(call => call[1] === 'x.apply'), ['run', 'x.apply', '1']);
});
test('Words in files that are not code have their own heading, the window goes away with its last tab, and nothing found is said beside the button', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java'), other = 'file://' + at('src/demo/Calc.java');
  const usages = { id: '7', title: 'demo.Calc in Project Files', caption: 'Class', name: 'Calc', detail: 'of demo', where: 'Project Files', heading: 'Usages or implementing classes in Project Files' };
  const code = { uri, line: 4, column: 24, endLine: 4, endColumn: 28, type: 'Class static member access' }, words = { uri: other, line: 3, column: 14, endLine: 3, endColumn: 18, type: 'Unclassified', nonCode: true };
  await view.run('findUsagesWindow', { ...usages, places: [code, words] }); await page.waitForTimeout(60); await view.shot('usages-words');
  assert.deepEqual((await view.lines()).filter(line => !line.startsWith('    ')), ['Class', '  Calcof demo', 'Usages or implementing classes in Project Files1 result', '  Class static member access1 result', 'Non-code usages in Project Files1 result', '  Unclassified1 result']);
  await view.run('findUsagesWindow', { ...usages, places: [words] }); await page.waitForTimeout(60);
  assert.deepEqual((await view.lines()).filter(line => !line.startsWith('  ')), ['Class', 'Non-code usages in Project Files1 result']);
  await page.getByRole('button', { name: 'Close Tab' }).click(); await page.waitForTimeout(30); assert.deepEqual(view.calls.slice(-2), [['run', 'rocketbrain.java.findUsages.close', { id: '7' }], ['hide']]);

  await page.evaluate(() => { const button = document.createElement('button'); button.className = 'test-find-button'; button.style.cssText = 'position:fixed;left:4px;top:500px;width:30px;height:30px'; document.body.append(button); });
  // What was not searched stands below the usages for a while, and another search takes it away.
  const note = page.locator('.rb-fw-note:visible'); await view.run('findUsagesWindow', { ...usages, places: [words], notes: ['Shop is not connected.', 'One file was left out.'] }); await page.waitForTimeout(60);
  assert.equal((await note.innerText()).trim(), 'Shop is not connected. One file was left out.'); assert.equal(await page.getByRole('button', { name: 'Include them' }).count(), 0); await view.run('findUsagesWindow', { ...usages, places: [words] }); await page.waitForTimeout(60); assert.equal(await note.count(), 0);
  const box = page.locator('.rb-fd-nothing'); await view.run('findNothing', { heading: 'Usages of twice()', where: 'Project Files', notes: ['One file was left out.'] }); await view.shot('nothing-found');
  assert.deepEqual(await box.locator('.rb-fd-nothing-text > div').allTextContents(), ['Usages of twice()', "Nothing found in 'Project Files'", 'One file was left out.', 'Find Options… (Ctrl+Alt+Shift+F7)']);
  const place = await box.boundingBox(); assert.equal(place.x, 38); assert.ok(Math.abs(place.y + place.height / 2 - 515) <= 1);
  await page.keyboard.press('Escape'); assert.equal(await box.count(), 0);
  await view.run('findNothing', { heading: 'Usages of twice()', where: 'Project Files' }); await view.run('findNothing', { heading: 'Usages of add()', where: 'Project Files' }); assert.equal(await box.count(), 1);
  await box.getByRole('button', { name: 'Find Options…' }).click(); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'rocketbrain.java.findUsages.settings']); assert.equal(await box.count(), 0);
  // Without a button of the tool window on screen the word stands at the bottom of the editor, in its middle; a search of
  // another kind names its own command for the link and may keep the key behind it.
  await page.evaluate(() => { document.querySelector('.test-find-button').remove(); const editor = document.createElement('div'); editor.className = 'part editor'; editor.style.cssText = 'position:fixed;left:300px;top:40px;width:500px;height:400px'; document.querySelector('.monaco-workbench').append(editor); });
  await view.run('findNothing', { heading: 'Usages of notes.sql', where: 'Project Files', options: { command: 'again', key: true } });
  assert.deepEqual(await box.locator('.rb-fd-nothing-text > div').allTextContents(), ['Usages of notes.sql', "Nothing found in 'Project Files'", 'Find Options… (Ctrl+Alt+Shift+F7)']);
  const low = await box.boundingBox(), height = await page.evaluate(() => innerHeight); assert.ok(Math.abs(low.x + low.width / 2 - 550) <= 1, `${low.x} ${low.width}`); assert.equal(Math.round(low.y + low.height), height - 28);
  await view.run('findNothing', { heading: 'Rows', where: 'Project', options: { command: 'again' } }); assert.equal((await box.locator('.rb-fd-nothing-text > div').allTextContents()).at(-1), 'Find Options…');
  await box.getByRole('button', { name: 'Find Options…' }).click(); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'again']);
});

test('Find Usages and DataGrip use the same window in their own way', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java');
  await view.run('findUsagesWindow', { id: '1', title: 'demo.Calc in Project Files', caption: 'Class', name: 'Calc', detail: 'of demo', where: 'Project Files', places: [{ uri, line: 4, column: 24, endLine: 4, endColumn: 28, type: 'Java reference' }, { uri, line: 4, column: 41, endLine: 4, endColumn: 45, type: 'Java reference' }] });
  await page.waitForTimeout(60); await view.shot('usages-window');
  assert.deepEqual(await view.lines(), ['Class', '  Calcof demo', 'Usages in Project Files1 result', '  Java reference1 result', '    ps-tests1 result', '      demo1 result', '        CalcTest.java1 result', '          4 int one() { return Calc.add(1, 2) + Calc.twice(2); } ◀']);
  await page.keyboard.press('Control+F5'); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'rocketbrain.java.findUsages.rerun', { id: '1' }]);

  const other = await open(t, { mode: 'database', files: { 'a/one.sql': 'select 1;\nselect 2;\n', 'two.sql': 'select 3;\n' }, answers: { ...answers, 'rocketbrain.project.findGroups': {} } });
  await other.run('findInFilesDialog', { directory: at('a') }); assert.deepEqual(await other.page.locator('.rb-fd-kind').allTextContents(), ['Scope', 'Directory']); assert.equal((await other.dialog.boundingBox()).width, 556);
  await other.type('select'); assert.equal(await other.count(), '2 matches in 1 file'); await other.page.keyboard.press('Alt+s'); await other.settled(); await other.shot('dg-find');
  await other.page.keyboard.press('Control+Enter'); await other.page.waitForTimeout(60); await other.shot('dg-find-window');
  assert.deepEqual((await other.lines()).slice(0, 3), ['Targets', "  Occurrences of 'select' in Project Files", 'Unclassified3 results']);
});

test('the tables Full-text Search found stand below their data source and schema, and one opens its rows', options, async t => {
  const view = await open(t, { mode: 'database' }), { page } = view;
  const table = (name, count, index) => ({ uri: `rocketbrain-fulltext:/file-1/main/${name}.sql`, line: 2, column: 14, endLine: 2, endColumn: 14 + name.length, type: 'Usage in Database Schema',
    table: { source: 'kept.sqlite', engine: 'sqlite', schema: 'main', name, kind: 'table', count, command: 'rocketbrain.db.fullText.open', args: [{ id: 'full-text:2', index }] } });
  await view.run('findUsagesWindow', { id: 'full-text:2', title: "Occurrences of '12'", caption: 'Targets', name: "Occurrences of '12' in database", icon: 'search', where: 'Database Schema', heading: 'Usage in Database Schema',
    places: [table('shelf', '10+', 0), table('notes', '2', 1)], again: 'rocketbrain.db.fullText.again', settings: 'rocketbrain.db.searchRows', closed: 'rocketbrain.db.fullText.closed' }, false);
  await page.waitForTimeout(60); await view.shot('full-text-found');
  assert.deepEqual((await view.lines()).map(line => line.replace(' ◀', '')), ['Targets', "  Occurrences of '12' in database", 'Usage in Database Schema2 results', '  kept.sqlite2 results', '    main2 results', '      shelf(10+)', '      notes(2)']);
  await page.locator('.rb-fw [role=treeitem]', { hasText: 'notes(2)' }).dblclick(); await page.waitForTimeout(30);
  assert.deepEqual(view.calls.filter(call => call[1] === 'rocketbrain.db.fullText.open'), [['run', 'rocketbrain.db.fullText.open', { id: 'full-text:2', index: 1 }]]);
  await page.keyboard.press('Control+F5'); await page.waitForTimeout(30); assert.deepEqual(view.calls.at(-1), ['run', 'rocketbrain.db.fullText.again', { id: 'full-text:2' }]);
});

test('the usages of a symbol stand below classes and methods, and kinds of usages can be left out', options, async t => {
  const uri = 'file://' + at('test/demo/CalcTest.java'), other = 'file://' + at('src/demo/Calc.java'), type = { name: 'CalcTest', kind: 'class', access: 'public' }, method = { name: 'one()', kind: 'method', access: 'package' };
  const view = await open(t, { answers: { ...answers, 'rocketbrain.project.findOwners': { [uri]: [[type], [type, method], [type, method], [type]], [other]: [[{ name: 'Calc', kind: 'interface', access: 'package' }]] } } }), { page } = view;
  const place = (line, column, kind, own = uri) => ({ uri: own, line, column, endLine: line, endColumn: column + 4, type: kind }), usages = { id: '3', title: 'demo.Calc in Project Files', caption: 'Class', name: 'Calc', where: 'Project Files', access: true };
  await view.run('findUsagesWindow', { ...usages, places: [place(3, 14, 'Value read'), place(4, 24, 'Value read'), place(4, 41, 'Value read'), place(6, 19, 'Value write'), place(1, 1, 'Usage in import', other)] }); await page.waitForTimeout(60); await view.shot('usages-owners');
  const read = ['  Value read2 results', '    ps-tests2 results', '      demo2 results', '        CalcTest2 results', '          one()1 result', '            4 int one() { return Calc.add(1, 2) + Calc.twice(2); }', '          3 public class CalcTest {'];
  const write = ['  Value write1 result', '    ps-tests1 result', '      demo1 result', '        CalcTest1 result', '          6 String name = "Calc";'], imports = ['  Usage in import1 result', '    ps-tests1 result', '      demo1 result', '        Calc1 result', '          1 package demo;'];
  const lines = async () => (await view.lines()).slice(2).map(line => line.replace(' ◀', '')), press = async name => {
    // What doesn't fit into the bar stands behind its last button.
    const button = page.getByRole('button', { name, exact: true }); if (await button.isVisible()) await button.click(); else { await page.getByRole('button', { name: 'Show More' }).click(); await page.locator('.rb-tool-window-context-menu').getByText(name, { exact: true }).click(); } await page.waitForTimeout(30);
  };
  assert.deepEqual(await lines(), ['Usages in Project Files4 results', ...imports, ...read, ...write]);
  assert.deepEqual(await page.locator('.rb-gitw-badge').evaluateAll(list => list.map(item => item.title)), ['package', 'public', 'package', 'public']);
  await press('Show Import Statements'); assert.deepEqual(await lines(), ['Usages in Project Files3 results', ...read, ...write]); await press('Show Write Access'); assert.deepEqual(await lines(), ['Usages in Project Files2 results', ...read]);
  assert.deepEqual(await page.locator('.rb-fw .rb-gitw-side button[aria-pressed=false]').evaluateAll(list => list.map(item => item.getAttribute('aria-label'))), ['Show Write Access', 'Show Import Statements']);
  await press('Show Read Access'); assert.deepEqual(await lines(), ['Usages in Project Files0 results']); for (const name of ['Show Read Access', 'Show Write Access', 'Show Import Statements']) await press(name); assert.equal((await lines()).length, 18);
  // Found words keep the rows of their files, with the methods below, and have none of these buttons.
  await view.run('findInFilesDialog'); await view.type('calc'); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(80); await press('Expand All');
  assert.deepEqual((await view.lines()).slice(-6), ['        CalcTest.java4 results', '          one()1 result', '            4 int one() { return Calc.add(1, 2) + Calc.twice(2); }', '          3 public class CalcTest {', '          5 // Calc in a comment', '          6 String name = "Calc";']); assert.equal(await page.getByRole('button', { name: 'Show Read Access' }).isVisible(), false);
});

test('a pinned tab is left alone, the tab menu is about the tab under the mouse, and View Options are kept', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java');
  const place = (line, column) => ({ uri, line, column, endLine: line, endColumn: column + 4, type: 'Java reference' }), names = [];
  const find = async (name, id = String(names.push(name)), newTab) => { await view.run('findUsagesWindow', { id, title: name, caption: 'Class', name, where: 'Project Files', places: [place(4, 24)] }, newTab); await page.waitForTimeout(40); };
  const tabs = () => page.locator('.rb-terminal-tab').evaluateAll(list => list.map(item => `${item.getAttribute('aria-selected') === 'true' ? '*' : ''}${item.textContent}${item.querySelector('.rb-tab-pinned') ? ' (pin)' : ''}`));
  const option = name => page.evaluate(name => window.find.option(name), name), run = name => view.run('findTab.' + name), target = () => run('target');
  await find('one'); await find('two'); assert.deepEqual(await tabs(), ['*two'], 'the chosen tab takes the next usages'); assert.deepEqual(await target(), { own: false, id: '2' });
  await run('pin'); assert.deepEqual(await tabs(), ['*two (pin)']); assert.deepEqual([await option('pinned'), await option('loose'), await option('many')], [true, false, false]); assert.equal((await target()).own, true); await view.shot('find-pinned');
  await find('three'); assert.deepEqual(await tabs(), ['two (pin)', '*three']);
  // Another tab without a pin is not taken when the chosen one has it.
  await page.locator('.rb-terminal-tab').first().click(); await find('four'); assert.deepEqual(await tabs(), ['two (pin)', 'three', '*four']);
  // The chosen tab stays with a right click. Escape forgets the tab under the mouse.
  await page.locator('.rb-terminal-tab').first().click({ button: 'right' }); assert.deepEqual([(await tabs())[2], await option('pinned')], ['*four', true]);
  await page.keyboard.press('Escape'); assert.equal(await option('pinned'), false); await run('next'); assert.equal((await tabs())[0], '*two (pin)'); await run('previous');
  // The pin takes itself off; the cross closes.
  await page.getByRole('button', { name: 'Unpin Tab' }).click(); assert.deepEqual(await tabs(), ['two', 'three', '*four']);
  await page.locator('.rb-terminal-tab').nth(1).click({ button: 'right' }); await run('close'); assert.deepEqual(await tabs(), ['two', '*four']);
  await run('pin'); await page.locator('.rb-terminal-tab').first().click({ button: 'right' }); await run('closeOthers'); assert.deepEqual(await tabs(), ['*two'], 'a pinned tab closes too');
  // Open Results in New Tab.
  await run('usagesInNewTab'); assert.equal(await option('usagesInNewTab'), true); assert.equal((await target()).own, true); await find('five'); assert.deepEqual(await tabs(), ['two', '*five']);
  assert.equal(JSON.parse(await page.evaluate(() => window.stored)).usagesInNewTab, true); await run('usagesInNewTab');
  // Navigate with Single Click.
  const opened = () => view.calls.filter(call => call[0] === 'open'), row = page.locator('.rb-fw [role=treeitem]').last(); view.calls.length = 0;
  await row.click(); await page.waitForTimeout(30); assert.deepEqual(opened(), []); await run('singleClick'); await row.click(); await page.waitForTimeout(30);
  assert.deepEqual(opened(), [['open', at('test/demo/CalcTest.java'), 4, 24, true, null]]);
  await run('closeAll'); assert.deepEqual([await tabs(), await option('any')], [[], false]);
});

// Ctrl+F4 in Find of the installed 0.494.0 left the focus on the page itself, and the next key went nowhere.
test('a closed tab hands the focus to the tab shown in its place', options, async t => {
  const view = await open(t), { page } = view, uri = 'file://' + at('test/demo/CalcTest.java');
  await view.run('findTab.usagesInNewTab');
  for (const name of ['one', 'two', 'three']) { await view.run('findUsagesWindow', { id: name, title: name, caption: 'Class', name, where: 'Project Files', places: [{ uri, line: 4, column: 24, endLine: 4, endColumn: 28, type: 'Java reference' }] }); await page.waitForTimeout(40); }
  const focused = () => page.evaluate(() => { const active = document.activeElement; return [active.getAttribute('role'), !!active.closest('.rb-fw'), document.querySelector('.rb-terminal-tab[aria-selected=true]')?.textContent]; });
  assert.deepEqual(await focused(), ['tree', true, 'three']);
  await view.run('findTab.close'); assert.deepEqual(await focused(), ['tree', true, 'two']); await page.keyboard.press('Home');
  // The focus of another place stays there.
  await page.evaluate(() => { const field = document.body.appendChild(document.createElement('input')); field.id = 'other'; field.focus(); });
  await view.run('findTab.close'); assert.equal(await page.evaluate(() => document.activeElement.id), 'other');
});

test('Sort Members Alphabetically puts the methods of a class in order, and lines and classes stay', async () => {
  const bundle = await findBundle({ format: 'cjs', platform: 'node' }), module = { exports: {} }; new Function('module', 'exports', 'require', bundle)(module, module.exports, require);
  const uri = 'file:///p/A.java', type = name => ({ name, kind: 'class', access: 'public' }), method = name => ({ name, kind: 'method', access: 'public' }), lines = Array.from({ length: 9 }, (_, i) => `line ${i + 1}`);
  const place = (line, ...within) => ({ uri, line, column: 1, endLine: line, endColumn: 5, text: lines[line - 1], from: 0, to: 4, within, type: 'Java reference' });
  const found = { usages: true, title: 'x', caption: 'Class', name: 'x', where: 'Project Files', more: false, places: [place(2, type('A'), method('walk()')), place(4, type('A'), method('add(int)')), place(5, type('A'), method('add()')), place(6, type('A')), place(3, type('A')), place(7, type('Z')), place(8, type('B'))] };
  const names = sorted => { const out = [], visit = rows => { for (const row of rows ?? []) { out.push(row.text); visit(row.rows); } };
    visit(module.exports.findRows(found, { mode: 'java', sorted, grouping: { directory: false, module: false, package: false, test: false, type: false, merge: false }, groups: {}, excluded: new Set(), file: () => ({ name: 'A.java', folder: '' }) })); return out.filter(text => /\(|^line/.test(text)); };
  const plain = names(false), sorted = names(true);
  assert.deepEqual(sorted.filter(text => text.includes('(')), ['add()', 'add(int)', 'walk()']); assert.deepEqual(plain.filter(text => text.includes('(')), ['walk()', 'add(int)', 'add()']);
  // Below their methods first, then the lines outside of them in the order they were found.
  assert.deepEqual(plain.filter(text => text.startsWith('line')), ['line 2', 'line 4', 'line 5', 'line 6', 'line 3', 'line 7', 'line 8']); assert.deepEqual(sorted.filter(text => text.startsWith('line')), ['line 5', 'line 4', 'line 2', 'line 6', 'line 3', 'line 7', 'line 8']);
});

test('Places move with the edits around them, and contexts tell comments from strings', async () => {
  const module = { exports: {} }; new Function('module', 'exports', await findBundle({ format: 'cjs', platform: 'node' }))(module, module.exports);
  const { findContexts, findFilterFits, findPattern, findPieces, findShownLine, moveFindPlaces, readFindMask, readFindView } = module.exports;
  const place = (line, column, endLine = line, endColumn = column + 4) => ({ uri: 'a', line, column, endLine, endColumn }), edit = (from, text) => ({ ...from, text });
  assert.deepEqual(moveFindPlaces([place(3, 1), place(3, 10), place(4, 1)], [edit(place(3, 5), 'Sum')]), [place(3, 1), place(3, 9), place(4, 1)]);
  assert.deepEqual(moveFindPlaces([place(3, 10), place(5, 2)], [edit(place(3, 2), 'one\ntwo')]), [place(4, 8), place(6, 2)]);
  assert.deepEqual(moveFindPlaces([place(3, 20)], [edit(place(3, 2), 'ab'), edit(place(3, 10), 'abcdef')]), [place(3, 20)]);
  assert.deepEqual(moveFindPlaces([place(3, 6)], [edit(place(3, 5), 'x')]), [], 'a place that was changed itself goes');
  assert.deepEqual(moveFindPlaces([{ ...place(3, 6), uri: 'b' }], [edit(place(3, 1), 'x')]).length, 1);
  const java = 'int a; // one "x"\nString s = "/* no */"; /* two\n */ char c = \'"\';', kinds = findContexts(java, 'A.java').map(([from, to, kind]) => [java.slice(from, to), kind]);
  assert.deepEqual(kinds, [['// one "x"', 'comment'], ['"/* no */"', 'string'], ['/* two\n */', 'comment'], ["'\"'", 'string']]);
  assert.deepEqual(findContexts("select 'it''s' -- x", 'a.sql').map(([from, to, kind]) => [from, to, kind]), [[7, 14, 'string'], [15, 19, 'comment']]);
  assert.deepEqual(findContexts('a # b', 'a.txt'), []);
  assert.deepEqual(['anywhere', 'comments', 'strings', 'exceptComments', 'exceptStrings', 'exceptBoth'].map(name => [findFilterFits(name, 'comment'), findFilterFits(name, 'string'), findFilterFits(name, undefined)].map(Number).join('')), ['111', '100', '010', '011', '101', '001']);
  assert.deepEqual(findShownLine('    int calc;\r', 8, 12), { text: 'int calc;', from: 4, to: 8 });
  assert.deepEqual(findPieces('a calc b calc', [[9, 13], [2, 6]], 'm').map(piece => piece.className ? `[${piece.text}]` : piece.text), ['a ', '[calc]', ' b ', '[calc]']);
  assert.deepEqual(readFindMask('*.java, !Test*.java'), { include: ['*.java'], exclude: ['Test*.java'] }); assert.throws(() => readFindMask('../x'));
  assert.equal(findPattern({ text: 'a\nb' }).isMultiline, true); assert.equal(findPattern({ text: 'a b' }).isMultiline, undefined);
  const view = readFindView('{"query":{"text":"old","matchCase":true,"kind":"module"},"texts":["a",3],"split":7}');
  assert.deepEqual([view.query.text, view.query.matchCase, view.query.kind, view.texts, view.split, view.grouping.package], ['', true, 'project', ['a'], 0.36, true]);
  // Keep last selected search scope, of Advanced Settings.
  assert.deepEqual(['module', 'directory', 'scope', 'project', 'elsewhere', undefined].map(kind => readFindView(JSON.stringify({ query: { kind } }), true).query.kind), ['module', 'directory', 'scope', 'project', 'project', 'project']);
});

test('the definitions that a data source keeps are shown with their lines, also behind the first one', options, async t => {
  const told = { '/shop/schema/inventory/routine/two.sql': 'create procedure two()\nbegin\n  select label(1);\nend', '/shop/schema/inventory/trigger/before_loan.sql': 'create trigger before_loan before insert on loan for each row set new.a = label(1)' };
  const view = await open(t, { mode: 'database', told, answers: { ...answers, 'rocketbrain.project.findGroups': {} } }), { page } = view;
  const place = (name, line, column, type, title) => ({ uri: `rocketbrain-usage-source:${name}?7`, line, column, endLine: line, endColumn: column + 5, type, unit: { id: title, title, icon: 'symbol-method' } }), [routine, trigger] = Object.keys(told);
  await view.run('findUsagesWindow', { id: 'sql:2', title: 'inventory.label in Project Files', caption: 'Routine', name: 'label', detail: 'inventory [shop]', where: 'Project Files', places: [place(routine, 3, 10, 'Usage in Routines', 'two'), place(trigger, 1, 74, 'Usage in Triggers', 'before_loan')] });
  await page.waitForTimeout(80); await page.getByRole('button', { name: 'Show More', exact: true }).click(); await view.pick('Expand All'); await page.waitForTimeout(40); await view.shot('sql-definitions');
  const lines = await view.lines();
  assert.ok(lines.some(line => /^\s+3 select label\(1\);/.test(line)), lines.join('\n')); assert.ok(lines.some(line => line.includes('1 create trigger before_loan before insert on loan for each row set new.a = label(1)')), lines.join('\n'));
  assert.deepEqual(lines.filter(line => line.startsWith('Usage in')), ['Usage in Routines1 result', 'Usage in Triggers1 result']);
  assert.ok((await page.evaluate(() => held.length)) <= 1, 'only the preview may hold a text');
});

test('the usages of SQL stand below their statement with read and write, only the way to the first is open, and Show Usages lists them at the caret', options, async t => {
  const text = "select id, label from crate;\ninsert into crate (id, label) values (1, 'a');\ncreate view boxes as select label from crate;\n";
  const view = await open(t, { mode: 'database', files: { 'observe.sql': text }, answers: { ...answers, 'rocketbrain.project.findGroups': {} } }), { page } = view, uri = 'file://' + at('observe.sql');
  const place = (line, column, type, access, unit) => ({ uri, line, column, endLine: line, endColumn: column + 5, type, access, unit });
  const one = { id: 's1', title: 'select id, label from crate' }, two = { id: 's2', title: "insert into crate (id, label) values (1, 'a')" }, three = { id: 's3', title: 'boxes', icon: 'eye' };
  const places = [place(1, 23, 'Value read', 'read', one), place(2, 13, 'Value write', 'write', two), place(3, 40, 'Value read', 'read', three)];
  await view.run('findUsagesWindow', { id: 'sql:1', title: 'main.crate in Project Files', caption: 'Table', name: 'crate', detail: 'main [second.sqlite]', icon: 'symbol-structure', where: 'Project Files', access: true, places,
    again: 'rocketbrain.sql.findUsages.again', settings: 'rocketbrain.sql.findUsages.settings', closed: 'rocketbrain.sql.findUsages.closed' });
  await page.waitForTimeout(80); await view.shot('sql-usages');
  assert.deepEqual(await view.lines(), ['Table', '  cratemain [second.sqlite]', 'Value read2 results', '  observe.sql2 results', '    select id, label from crate1 result', '      1 select id, label from crate; ◀', '    boxes1 result', 'Value write1 result']);
  assert.deepEqual(await page.locator('.rb-fw [role=treeitem] .codicon-arrow-left').count(), 1, 'the open read line has its arrow');
  await page.getByRole('button', { name: 'Show Read Access', exact: true }).click(); await page.waitForTimeout(40);
  assert.deepEqual((await view.lines()).slice(2), ['Value write1 result', '  observe.sql1 result', "    insert into crate (id, label) values (1, 'a')1 result", "      2 insert into crate (id, label) values (1, 'a'); ◀"]);
  await page.locator('.rb-fw [role=treeitem]', { hasText: 'Value write' }).click(); await page.keyboard.press('Control+F5'); await page.waitForTimeout(30); assert.deepEqual(view.calls.filter(call => /^rocketbrain\.sql/.test(call[1])), [['run', 'rocketbrain.sql.findUsages.again', { id: 'sql:1' }]]);

  // Show Usages: one row a line, the usage at the caret marked Current and not chosen, and the keys of the original.
  const shown = await page.evaluate(([request, text]) => {
    const lines = text.split('\n'); window.popup = finding.showUsagesPopup({ root: document.querySelector('.monaco-workbench'), menu: () => undefined, scopes: async () => [] }, request, (_, line) => lines[line - 1], { x: 40, y: 60 });
    window.popup.answer.then(value => { window.answered = value ?? null; }); const box = window.popup.element.getBoundingClientRect();
    return { width: box.width, head: window.popup.element.querySelector('.rb-up-head').textContent, rows: [...window.popup.element.querySelectorAll('.rb-up-row')].map(row => `${row.textContent}${row.getAttribute('aria-selected') === 'true' ? ' ◀' : ''}`), bold: [...window.popup.element.querySelectorAll('.rb-up-text b')].map(item => item.textContent) };
  }, [{ caption: 'Table', name: 'crate', detail: 'main [second.sqlite]', where: 'Project Files', access: true, places, from: { uri, line: 2, column: 15 } }, text]);
  await view.shot('sql-show-usages');
  assert.deepEqual(shown, { width: 390, head: 'Table crate main [second.sqlite]3 usages', bold: ['crate', 'crate', 'crate'],
    rows: ['observe.sql1select id, label from crate; ◀', "observe.sql2insert into crate (id, label) values (1, 'a');Current", 'observe.sql3create view boxes as select label from crate;'] });
  await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.waitForTimeout(20);
  assert.deepEqual(await page.evaluate(() => window.answered), { action: 'open', index: 2 });
  assert.equal(await page.locator('.rb-up').count(), 0);
});
