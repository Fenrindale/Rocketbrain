'use strict';

// The file dialogs of the Project tool window (desktop/workbench/rocketbrainProjectDialogs.ts) in a browser, with the requests
// src/project-files.js makes for them.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { conflictRow, copyClassForm, copyForm, deleteForm, describeTarget, moveForm, moveQuestion, packageQuestion, pathRows, renameForm, safeDeleteForm } = require('../src/project-files');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5',
  descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'editor-background': '#1e1f22', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30',
  'button-secondaryForeground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'editorWidget-background': '#2b2d30', focusBorder: '#3574f0', 'editorLineNumber-foreground': '#4b5059',
  'editor-lineHighlightBackground': '#26282e', 'editor-wordHighlightBackground': '#373b39' };
const build = (contents, options) => buildSync({ stdin: { contents, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, ...options }).outputFiles[0].text;
const project = path.resolve('/work/ps-tests'), source = path.join(project, 'src'), at = (...names) => path.join(source, 'demo', ...names);
const classText = kind => `package demo;\n\npublic ${kind} Level {\n}\n`;
const target = (file, text) => describeTarget({ file, directory: text === undefined && !path.extname(file) }, { text, sourceRoot: source });

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{--monaco-monospace-font:Consolas,monospace;${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px"><div class="monaco-list" tabindex="0"></div></div>`);
  await page.addScriptTag({ content: build("export * from './rocketbrainProjectDialogs';", { format: 'iife', globalName: 'made' }) });
  await page.evaluate(() => {
    const commands = {};
    window.dialogs = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined }; window.results = []; window.ran = [];
    made.connectProjectDialogs({ dialogs, run: async (...words) => {
      ran.push(words);
      if (words[0] === 'rocketbrain.project.javaDestination') return window.destination?.(words[1]);
      return '/work/ps-tests/other';
    }, command: (id, run) => { commands[id] = run; } });
    window.copyOne = request => { void commands['rocketbrain.desktop.copyProjectFileDialog'](request).then(answer => results.push(answer ?? null)); };
    window.ask = request => { void commands['rocketbrain.desktop.projectItemDialog'](request).then(answer => results.push(answer ?? null)); };
    window.files = (request, clipboard) => commands['rocketbrain.desktop.fileClipboard'](request, clipboard);
    document.querySelector('.monaco-list').focus();
  });
  return { page, dialog: page.locator('.rb-gitd'), ask: request => page.evaluate(value => ask(value), request), results: () => page.evaluate(() => results),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); },
    labels: () => page.locator('.rb-gitd .rb-dialog-choice-label').allTextContents(), buttons: () => page.locator('.rb-gitd .rb-dialog-actions button').evaluateAll(list => list.map(item => item.textContent + (item.disabled ? ' (off)' : ''))) };
}

test('Rename of a type asks for the new name with the recorded options', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view;
  await view.ask(renameForm(target(at('Level.java'), classText('enum')), 'Level'));
  await view.shot('rename-enum');
  assert.equal(Math.round((await dialog.boundingBox()).width), 427);
  assert.equal(await dialog.locator('.rb-pd-label').textContent(), "Rename enum 'demo.Level' and its usages to:");
  assert.deepEqual(await view.labels(), ['Search in comments and strings', 'Search for text occurrences', 'Rename tests', 'Rename inheritors', 'Rename variables']);
  assert.deepEqual(await view.buttons(), ['? (off)', 'Refactor', 'Preview (off)', 'Cancel']);
  assert.equal(await page.evaluate(() => getSelection().toString() || document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)), 'Level');
  await page.keyboard.type('Grade');
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: [], name: 'Grade' }]);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'monaco-list', 'the tree gets the focus back');
});

test('Rename of a file selects the name without its extension, and an empty name cannot be given', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.ask(renameForm(target(at('notes.txt')), 'notes.txt'));
  await view.shot('rename-file');
  await page.waitForFunction(() => document.activeElement.selectionEnd === 5);
  await page.keyboard.type('readme');
  assert.equal(await page.evaluate(() => document.activeElement.value), 'readme.txt');
  await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
  assert.deepEqual(await view.buttons(), ['? (off)', 'Refactor (off)', 'Preview (off)', 'Cancel']);
  await page.keyboard.press('Enter'); assert.deepEqual(await view.results(), []);
  await page.keyboard.press('Escape'); assert.deepEqual(await view.results(), [null]);
});

test('Rename answers its boxes, the scope and Preview when the searches are there', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, scopes = [{ id: 'project', label: 'Project Files' }, { id: 'tests', label: 'Project Test Files' }];
  await view.ask(renameForm(target(at('notes.txt')), 'notes.txt', { scopes })); assert.deepEqual(await view.buttons(), ['? (off)', 'Refactor', 'Preview', 'Cancel']);
  const scope = page.getByRole('combobox', { name: 'Scope' }); assert.equal(await scope.isEnabled(), true); await scope.selectOption('tests');
  await page.getByRole('checkbox', { name: 'Search in comments and strings' }).uncheck(); await page.getByRole('button', { name: 'Preview' }).click();
  const [answer] = await view.results(); assert.deepEqual([answer.action, answer.name, answer.checks, answer.scope], ['preview', 'notes.txt', ['references'], 'tests']);
});

test('Delete asks about types with a usage search and about directories with a question', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view;
  await view.ask(deleteForm([target(at('Level.java'), classText('enum'))]));
  await view.shot('delete-enum');
  assert.deepEqual(await view.labels(), ['Safe delete (with usage search)', 'Search in comments and strings', 'Search for text occurrences']);
  assert.ok(Math.max(...await page.locator('.rb-gitd .rb-dialog-choice-label').evaluateAll(list => list.map(item => item.getBoundingClientRect().height))) < 24, 'each option stays on one line');
  assert.deepEqual([await dialog.locator('input').evaluateAll(list => list.map(item => [item.checked, item.disabled])), await page.evaluate(() => document.activeElement.textContent)], [[[true, false], [false, false], [true, false]], 'OK']);
  const off = () => dialog.locator('input').evaluateAll(list => list.map(item => item.disabled));
  await dialog.getByText('Safe delete').click(); assert.deepEqual(await off(), [false, true, true]);
  await dialog.getByText('Safe delete').click(); assert.deepEqual(await off(), [false, false, false]);
  await dialog.getByRole('button', { name: 'OK' }).click();
  await view.ask(deleteForm([target(source + path.sep + 'demo')]));
  await view.shot('delete-directory');
  assert.match(await dialog.locator('.rb-gitd-text').textContent(), /^Delete directory "demo"\?/u);
  assert.deepEqual(await view.buttons(), ['Delete', 'Cancel']);
  await page.keyboard.press('Enter');
  await view.ask(packageQuestion('demo', [at(), path.join(project, 'test', 'demo')], at()));
  await view.shot('rename-package');
  assert.deepEqual(await view.buttons(), ['All Directories', 'Selected Directory Only', 'Cancel']);
  await dialog.getByRole('button', { name: 'Selected Directory Only' }).click();
  assert.deepEqual((await view.results()).map(answer => [answer.action, answer.checks]), [['ok', ['safe', 'occurrences']], ['ok', []], ['one', []]]);
});

test('Safe Delete is the window of the editor, for files, packages and folders too', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view;
  await view.ask(safeDeleteForm([target(at('Level.java'), classText('class'))]));
  await view.shot('safe-delete-class'); const box = await dialog.boundingBox();
  assert.deepEqual([box.width, await dialog.locator('.rb-dialog-title, h2').first().textContent(), await view.labels(), await view.buttons()], [449, 'Safe Delete', ['Search in comments and strings', 'Search for text occurrences'], ['? (off)', 'OK', 'Cancel']]);
  assert.match(await dialog.textContent(), /Search for usages and delete class "Level"\?/u);
  await page.keyboard.press('Enter');
  await view.ask(safeDeleteForm([target(source + path.sep + 'demo')])); await view.shot('safe-delete-package');
  assert.match(await dialog.textContent(), /Search for usages and delete package "demo"\?Undo may not bring all of it back\./u); await page.keyboard.press('Enter');
  await view.ask(safeDeleteForm([target(at('notes.txt'))], { comments: false })); await view.shot('safe-delete-file');
  assert.deepEqual(await view.labels(), ['Search in comments and strings']); await page.keyboard.press('Enter');
  assert.deepEqual((await view.results()).map(answer => answer.checks), [['occurrences'], ['comments', 'occurrences'], []]);
});

test('Move of a type has a package and a destination, of a file a directory', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view, level = target(at('Level.java'), classText('enum'));
  await view.ask(moveForm([level], { packages: ['demo', 'demo.more'], roots: [source, path.join(project, 'test')], folder: at(), project }));
  await view.shot('move-enum');
  assert.equal(await dialog.locator('.rb-pd-heading').textContent(), 'Move enum demo.Level');
  assert.deepEqual(await view.labels(), ['To package', 'Make inner class of', 'Search in comments and strings', 'Search for text occurrences', 'Open in editor']);
  await page.keyboard.type('demo.more');
  await dialog.getByLabel('Target destination directory:').selectOption({ index: 1 });
  await dialog.getByText('Open in editor').click();
  await dialog.getByRole('button', { name: 'Refactor' }).click();
  const [answer] = await view.results();
  assert.deepEqual({ ...answer, folder: path.basename(answer.folder) }, { action: 'ok', checks: [], package: 'demo.more', folder: 'test', open: true });
  await view.ask(moveForm([target(at('notes.txt'))], { packages: [], roots: [], folder: at(), project }));
  await view.shot('move-file');
  await dialog.getByRole('button', { name: 'Browse' }).click();
  await page.keyboard.press('Enter');
  assert.deepEqual((await view.results())[1], { action: 'ok', checks: [], folder: '/work/ps-tests/other', open: false });
  await view.ask(moveQuestion(target(at()), project));
  await view.shot('move-directory');
  assert.deepEqual(await view.buttons(), ['To Directory', 'To Source Root', 'Cancel']);
});

test('Project Move switches between the package and Choose Class, then previews the nested move', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  page.setDefaultTimeout(4200);
  await page.evaluate(() => { window.destination = ({ action }) => action === 'classes' ? { names: ['demo.Owner', 'demo.Level'] } : undefined; });
  const model = moveForm([target(at('Level.java'), classText('class'))], { packages: ['demo'], roots: [source, path.join(project, 'test')], folder: at(), project, inner: true });
  await view.ask(model);
  const move = page.getByRole('dialog', { name: 'Move', exact: true }), nested = move.getByRole('radio', { name: 'Make inner class of' });
  const owner = move.getByRole('textbox', { name: 'Destination class' }), folder = move.getByLabel('Target destination directory:');
  const preview = move.getByRole('button', { name: 'Preview' }), button = move.getByRole('button', { name: 'Choose Class' });
  const choose = page.getByRole('dialog', { name: 'Choose Class' });
  assert.equal(await nested.isEnabled(), true);
  assert.ok(await owner.isDisabled() && await button.isDisabled() && await preview.isDisabled());
  await folder.selectOption({ index: 1 });
  await nested.check();
  assert.ok(await folder.isDisabled() && await move.getByRole('button', { name: 'Browse' }).isDisabled());
  assert.ok(await move.getByRole('button', { name: 'Choose Destination Package' }).isDisabled());
  assert.ok(await owner.evaluate(n => n === document.activeElement));
  assert.ok(await preview.isDisabled() && await move.getByRole('button', { name: 'Refactor' }).isDisabled());
  await page.keyboard.press('Shift+Enter'); await choose.waitFor();
  await page.keyboard.press('Escape'); assert.equal(await owner.inputValue(), '');
  await button.click(); await choose.getByRole('textbox').fill('owner'); await choose.getByRole('button', { name: 'OK' }).click();
  assert.equal(await owner.inputValue(), 'demo.Owner');
  const comments = move.getByRole('checkbox', { name: 'Search in comments and strings' });
  assert.ok(await comments.isChecked() && await move.getByRole('checkbox', { name: 'Search for text occurrences' }).isChecked());
  await comments.uncheck();
  await move.getByRole('radio', { name: 'To package' }).check();
  assert.ok(await owner.isDisabled() && await folder.isEnabled() && await preview.isDisabled() && await comments.isDisabled());
  assert.equal(path.basename(await folder.inputValue()), 'test');
  await nested.check(); assert.equal(await owner.inputValue(), 'demo.Owner'); assert.ok(!await comments.isChecked());
  await move.getByRole('checkbox', { name: 'Open in editor' }).check();
  await preview.click();
  assert.deepEqual(await view.results(), [{ action: 'preview', checks: ['occurrences'], inner: 'demo.Owner', open: true }]);
});

test('Shift+Enter in Move follows the selected package and New Package creates a child before Move is accepted', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  page.setDefaultTimeout(3500);
  await page.evaluate(() => {
    window.destination = ({ action, name }) => action === 'packages' ? { names: ['', 'demo', 'demo.tools', 'other'] }
      : name === 'tools' ? { error: 'Already there' } : { done: true };
  });
  await view.ask(moveForm([target(at('Level.java'), classText('enum'))], { packages: ['demo'], roots: [source], folder: at(), project }));
  const packageBox = page.getByRole('dialog', { name: 'Choose Destination Package' });
  const value = packageBox.getByRole('textbox'), active = () => page.evaluate(() => document.activeElement.getAttribute('role') ?? document.activeElement.value);
  const selected = () => packageBox.locator('[role=treeitem][aria-selected=true]').getAttribute('data-key');
  const key = text => page.keyboard.press(text);
  await key('Shift+Enter');
  assert.deepEqual(await packageBox.evaluate(n => [n.offsetWidth, n.offsetHeight]), [540, 443]);
  assert.deepEqual([await active(), await selected(), await value.inputValue()], ['tree', 'p:demo', 'demo']);
  await key('Home'); assert.deepEqual([await selected(), await value.inputValue()], ['p:', '']);
  await key('ArrowDown'); await key('Enter'); await key('ArrowDown'); await key('Enter');
  assert.deepEqual([await selected(), await value.inputValue()], ['p:demo.tools', 'demo.tools']);
  await value.fill('unknown'); await key('Escape');
  assert.equal(await active(), 'demo');
  await page.getByRole('button', { name: 'Choose Destination Package' }).click();
  await packageBox.getByRole('button', { name: 'New Package…' }).click();
  const child = page.getByRole('dialog', { name: 'New Package' });
  assert.equal(await child.getByRole('button', { name: 'OK' }).isDisabled(), true);
  await page.keyboard.type('tools'); await key('Enter');
  assert.equal(await child.getByRole('alert').innerText(), 'Already there');
  await child.getByRole('textbox').fill('extra'); await key('Enter');
  assert.deepEqual([await active(), await selected(), await value.inputValue()], ['tree', 'p:demo.extra', 'demo.extra']);
  assert.deepEqual(await page.evaluate(() => ran.at(-1)), ['rocketbrain.project.javaDestination', { action: 'create', root: source, parent: 'demo', name: 'extra' }]);
  await value.fill('absent'); await key('Enter');
  assert.equal(await active(), 'demo.extra');
  assert.deepEqual(await view.results(), []);
  await key('Escape'); assert.deepEqual(await view.results(), [null]);
});

test('Copy Class uses the chosen source root, ignores late packages after cancel and accepts the default package', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, other = path.join(project, 'test');
  page.setDefaultTimeout(3500);
  await page.evaluate(() => {
    window.destination = () => new Promise(resolve => { window.later = resolve; });
  });
  await view.ask(copyClassForm(target(at('Level.java'), classText('enum')), { name: 'Level', packageName: 'demo', packages: ['demo'], root: source, roots: [source, other] }));
  const pack = page.locator('.rb-pd-browse input'), key = text => page.keyboard.press(text);
  await pack.press('Shift+Enter'); await key('Escape');
  await page.locator('select').selectOption({ index: 1 });
  await page.evaluate(() => { window.old = window.later; });
  await pack.press('Shift+Enter');
  assert.equal(await page.evaluate(() => ran.at(-1)[1].root), other);
  await page.evaluate(() => { later({ names: ['', 'second.app'] }); old({ names: ['', 'first'] }); });
  const box = page.getByRole('dialog', { name: 'Choose Destination Package' });
  assert.deepEqual(await box.locator('.rb-gitw-text').allTextContents(), ['<default>', 'second']);
  await box.getByRole('textbox').fill('second.app');
  assert.equal(await box.locator('[aria-selected=true]').getAttribute('data-key'), 'p:second.app');
  await box.getByRole('tree').press('Home');
  await box.getByRole('button', { name: 'OK', exact: true }).click();
  await key('Enter');
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: [], name: 'Level', package: '', folder: other, open: true }]);
});

test('Copy of a file asks for its name and directory, several files for the directory only', { skip: runtime.skip }, async t => {
  const view = await open(t), { dialog } = view, notes = target(at('notes.txt'));
  await view.ask(copyForm([notes], { name: 'notes.txt', folder: at() }));
  await view.shot('copy-file');
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['New name:', 'To directory:']);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await view.ask(copyForm([notes, target(at('a.txt'))], { name: '', folder: at() }));
  assert.equal(await dialog.locator('.rb-pd-heading').textContent(), 'Copy specified files');
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['To directory:']);
});

test('Copy Class asks for the name, the package and the source root, with Open in editor beside the buttons', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view, other = path.join(project, 'test');
  await view.ask(copyClassForm(target(at('Level.java'), classText('enum')), { name: 'Level', packageName: 'demo', packages: ['demo', 'demo.tools'], root: source, roots: [source, other] }));
  await view.shot('copy-class');
  assert.equal(await dialog.locator('.rb-dialog-title, h2').first().textContent(), 'Copy Class');
  assert.equal(await dialog.locator('.rb-pd-heading').textContent(), 'Copy enum demo.Level');
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['New name:', 'Destination package:', 'Target destination directory:']);
  const left = await dialog.locator('.rb-gitd-field .rb-dialog-input').evaluateAll(list => list.map(item => Math.round(item.getBoundingClientRect().left)));
  assert.equal(new Set(left).size, 1, 'the fields stand under each other');
  assert.deepEqual(await page.locator('datalist option').evaluateAll(list => list.map(item => item.value)), ['demo', 'demo.tools']);
  assert.deepEqual(await view.labels(), ['Open in editor']);
  await page.keyboard.type('Grade');
  await dialog.locator('select').selectOption({ index: 1 });
  await dialog.locator('.rb-gitd-field input').nth(1).fill('demo.tools');
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: [], name: 'Grade', package: 'demo.tools', folder: other, open: true }]);
});

test('Copy of one file from the editor or DataGrip uses the same dialog, and Shift+Enter chooses the directory', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view, request = { name: 'source.sql', directory: 'c:\\project\\', destinations: [{ label: 'project', path: 'c:\\project\\' }] };
  await page.evaluate(value => copyOne(value), request);
  assert.equal(await dialog.locator('.rb-pd-heading').textContent(), 'Copy file C:\\project\\source.sql');
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['New name:', 'To directory:']);
  await page.waitForFunction(() => document.activeElement.selectionEnd === 6, undefined, { timeout: 5000 });
  await page.keyboard.type('copied');
  await dialog.locator('.rb-gitd-field input').nth(1).press('Shift+Enter');
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitd-field input')[1].value === '/work/ps-tests/other');
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), [{ action: 'copy', values: { newName: 'copied.sql', directory: '/work/ps-tests/other', openInEditor: true } }]);
  await page.evaluate(value => copyOne(value), request);
  await page.keyboard.press('Escape');
  assert.equal((await view.results())[1], null);
  await page.evaluate(value => copyOne(value), { ...request, name: 'reports', isDirectory: true });
  assert.equal(await dialog.locator('.rb-pd-heading').textContent(), 'Copy directory C:\\project\\reports');
  assert.equal(await dialog.locator('.rb-pd-open input').isChecked(), false, 'Open in editor starts off for a directory');
  await page.waitForFunction(() => document.activeElement.selectionEnd === 7, undefined, { timeout: 5000 });
  await page.keyboard.press('Escape');
  assert.equal((await view.results())[2], null);
  await assert.rejects(page.evaluate(() => copyOne({ name: 'source.sql' })), /Choose a project file to copy/u);
});

test('Conflicts Detected shows each usage in its class with the source below', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view, file = path.join(project, 'test', 'demo', 'CalcTest.java');
  const text = 'package demo;\n\nclass CalcTest {\n  void adds() {\n    Calc.add(1, 2);\n  }\n  void doubles() {\n    Calc.twice(2);\n  }\n}\n';
  const row = line => conflictRow(text, { file, project, type: 'Class static member access', range: { start: { line, character: 4 }, end: { line, character: 8 } } });
  await view.ask({ kind: 'conflicts', title: 'Conflicts Detected', ok: 'Refactor Anyway', conflicts: [row(4), row(7)], find: true });
  await view.shot('conflicts');
  const box = await dialog.boundingBox();
  assert.deepEqual([box.width, box.height], [800, 600]);
  assert.deepEqual(await dialog.locator('.rb-gitw-text').allTextContents(), ['Class static member access', 'ps-tests', 'demo', 'CalcTest', 'adds()', 'Calc.add(1, 2);', 'doubles()', 'Calc.twice(2);']);
  assert.equal(await dialog.locator('.rb-pd-count').textContent(), '2 conflicts');
  assert.equal(await dialog.evaluate(node => node.scrollWidth - node.clientWidth), 0, 'nothing to scroll sideways');
  assert.equal(await dialog.locator('.rb-pd-here').textContent(), '5    Calc.add(1, 2);');
  await dialog.getByRole('button', { name: 'Next Occurrence' }).click();
  assert.equal(await dialog.locator('.rb-pd-here mark').textContent(), 'Calc');
  assert.equal(await dialog.locator('.rb-pd-here').textContent(), '8    Calc.twice(2);');
  assert.equal(await dialog.getByRole('button', { name: 'Next Occurrence' }).isDisabled(), true);
  assert.deepEqual(await view.buttons(), ['Open in Find Window', 'Refactor Anyway', 'Cancel']);
  await dialog.getByRole('button', { name: 'Refactor Anyway' }).click();
  await view.ask({ kind: 'conflicts', title: 'Conflicts Detected', conflicts: [row(4)], find: true });
  await dialog.getByRole('button', { name: 'Open in Find Window' }).click();
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: [] }, { action: 'find', checks: [] }]);
  assert.equal(await page.locator('.rb-gitd').count(), 0);
});

test('Copy Path/Reference lists every form of the path', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.ask({ kind: 'paths', title: 'Copy', paths: pathRows(target(at('Level.java'), classText('enum')), { folder: project }) });
  await view.shot('paths');
  assert.deepEqual(await page.locator('.rb-pd-paths .rb-new-label').allTextContents(), ['Absolute Path', 'File Name', 'Path from Content Root', 'Path from Source Root', 'Copy Reference']);
  assert.deepEqual((await page.locator('.rb-pd-paths .rb-pd-path').allTextContents()).slice(1), ['Level.java', 'src/demo/Level.java', 'demo/Level.java', 'demo.Level']);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), [{ action: 'reference', checks: [] }]);
  // From an editor there is the line of the caret, and the reference is looked for after the choice.
  const rows = pathRows(target(at('Level.java'), classText('enum')), { folder: project, line: 3, repository: path.dirname(project) });
  assert.deepEqual(rows.map(row => [row.label, Boolean(row.separator), row.detail]).slice(1), [['File Name', false, 'Level.java'], ['Path with Line Number', true, 'demo/Level.java:3'], ['Path from Content Root', false, 'src/demo/Level.java'],
    ['Path from Source Root', false, 'demo/Level.java'], ['Path From Repository Root', false, 'ps-tests/src/demo/Level.java'], ['Copy Reference', true, '']]);
  assert.deepEqual(pathRows({ file: path.resolve('/consoles/one/console.sql'), kind: 'file' }, { line: 1 }).map(row => [row.id, row.detail]).slice(1), [['name', 'console.sql'], ['line', 'one/console.sql:1'], ['reference', '']]);
  await view.ask({ kind: 'paths', title: 'Copy', paths: rows }); await view.shot('paths-editor'); await page.keyboard.press('Escape');
  await view.ask({ kind: 'paths', title: 'Copy', paths: [] }).then(() => assert.fail('an empty list is refused'), () => {});
});

const usageForm = { kind: 'form', title: 'Find Usages', ok: 'Find', width: 374, subject: { kind: 'Abstract method', name: 'area(double, boolean) of interface demo.Shape' }, caption: 'Find:',
  checks: [{ id: 'usages', label: 'Usages', checked: true }, { id: 'base', label: 'Search for base method usages', hint: 'Also finds the calls made through the method that is overridden', checked: true }, { id: 'overriding', label: 'Implementing methods' }, { id: 'text', label: 'Text occurrences' }, { id: 'single', label: 'Skip results tab with one usage' }],
  scopes: { value: 'project', list: [{ id: 'all', label: 'All Places', off: true }, { id: 'project', label: 'Project Files' }, { id: 'current', label: 'Current File' }] }, tab: 'on' };
test('Find Usages asks for what to find, where, and for a new tab', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view, scope = page.getByRole('combobox', { name: 'Scope' });
  await view.ask(usageForm); await view.shot('find-usages');
  assert.deepEqual(await dialog.locator('.rb-pd-label').allTextContents(), ['Abstract method area(double, boolean) of interface demo.Shape', 'Find:', 'Scope:']); assert.equal(await dialog.locator('.rb-pd-label strong').textContent(), usageForm.subject.name);
  assert.deepEqual((await view.labels()).map(label => label.replace(/Also.*/, ' (hint)')), ['Usages', 'Search for base method usages (hint)', 'Implementing methods', 'Text occurrences', 'Skip results tab with one usage', 'Open results in new tab']);
  assert.deepEqual(await view.buttons(), ['? (off)', 'Find', 'Cancel']);
  assert.equal(await scope.evaluate(node => document.activeElement === node), true); assert.deepEqual(await scope.locator('option').evaluateAll(list => list.map(item => item.disabled)), [true, false, false]);
  const tops = await dialog.locator('.rb-pd-checks > *').evaluateAll(list => list.map(item => Math.round(item.getBoundingClientRect().top))); assert.deepEqual([tops[3] - tops[2], tops[4] - tops[3]], [33, 33]);
  await scope.selectOption('current'); await page.getByRole('checkbox', { name: 'Implementing methods' }).check(); await page.getByRole('checkbox', { name: 'Open results in new tab' }).check(); await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: ['usages', 'base', 'overriding'], scope: 'current', tab: true }]);
  // A local variable has no places to choose, and without results there is no tab to add.
  await view.ask({ ...usageForm, subject: { kind: 'Local variable', name: 'all' }, checks: [usageForm.checks[4]], scopes: undefined, tab: 'off' }); await view.shot('find-usages-local');
  assert.equal(await scope.count(), 0); assert.equal(await page.getByRole('checkbox', { name: 'Open results in new tab' }).isDisabled(), true); assert.equal(await page.getByRole('checkbox', { name: 'Skip results tab with one usage' }).evaluate(node => document.activeElement === node), true);
  await page.keyboard.press('Escape'); assert.deepEqual((await view.results()).at(-1), null);
  await view.ask({ ...usageForm, scopes: { value: 'project' } }).then(() => assert.fail('a list is needed'), () => {});
});

test('cut files are known as cut until something else is taken', { skip: runtime.skip }, async t => {
  const { page } = await open(t);
  const seen = await page.evaluate(async () => {
    let held = [];
    const clipboard = { writeResources: async files => { held = files; }, readResources: async () => held }, read = () => files({ action: 'read' }, clipboard), out = [];
    await files({ action: 'write', files: ['file:///a'], cut: true }, clipboard); out.push(await read());
    held = ['file:///b']; out.push(await read());
    await files({ action: 'write', files: ['file:///a'] }, clipboard); out.push(await read());
    await files({ action: 'clear' }, clipboard); out.push(await read());
    return out;
  });
  assert.deepEqual(seen, [{ files: ['file:///a'], cut: true }, { files: ['file:///b'], cut: false }, { files: ['file:///a'], cut: false }, { files: [], cut: false }]);
});

// Rename… of a data source (src/db/connection-profiles-vscode.js; DataGrip 2026.3, orig-dg/pages-0338/d7.png).
test('a question can take a name: the whole name is chosen, OK stays pressable when it is emptied', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog } = view;
  await view.ask({ kind: 'question', title: 'Rename', width: 410, text: "Rename data source 'shelf.sqlite' to:", name: { value: 'shelf.sqlite' }, buttons: [{ id: 'ok', label: 'OK' }] });
  await view.shot('rename-data-source');
  assert.equal(Math.round((await dialog.boundingBox()).width), 410);
  assert.equal(await dialog.locator('.rb-gitd-mark').count(), 1);
  assert.equal(await dialog.locator('.rb-gitd-text').textContent(), "Rename data source 'shelf.sqlite' to:");
  assert.deepEqual(await view.buttons(), ['OK', 'Cancel']);
  await page.waitForFunction(() => document.activeElement.selectionEnd === 12);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.value, document.activeElement.selectionStart, document.activeElement.selectionEnd]), ['shelf.sqlite', 0, 12]);
  await page.keyboard.press('Backspace');
  assert.deepEqual(await view.buttons(), ['OK', 'Cancel']);
  await page.keyboard.type(' racks ');
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: [], name: 'racks' }]);
  await view.ask({ kind: 'question', title: 'Rename', text: "Rename data source 'racks' to:", name: { value: 'racks' }, buttons: [{ id: 'ok', label: 'OK' }] });
  await page.keyboard.press('Escape');
  assert.deepEqual(await view.results(), [{ action: 'ok', checks: [], name: 'racks' }, null]);
});
