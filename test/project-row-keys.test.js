'use strict';

// Keys on a row of the Project view (src/java/row-keys-vscode.js, src/java/row-subject.js, src/java/class-names.js,
// desktop/workbench/rocketbrainTreeKeys.ts, docs/desktop-04910-project-row-keys.md). What the original does was observed in IntelliJ IDEA 2026.3.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { readFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { createClassNames } = require('../src/java/class-names');
const { ROW, refactorRows, registerRowKeys, selectRows } = require('../src/java/row-keys-vscode');
const { filePage, onlyType, sizeText } = require('../src/java/row-subject');

const uriOf = file => ({ scheme: 'file', fsPath: file, path: file.replaceAll('\\', '/'), toString: () => 'file:///' + file.replaceAll('\\', '/') });
const wait = time => new Promise(resolve => setTimeout(resolve, time));
async function project(t, files) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-row-keys-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); }
  return { root, uri: name => uriOf(path.join(root, name)) };
}
const LAMP = 'package demo;\n\npublic class Lamp {\n  int level;\n}\n', PAIR = 'package demo;\n\nclass One {}\nclass Two {}\n';

test('a file is about a class when it has one type of its own name', () => {
  assert.deepEqual(onlyType(LAMP, '/x/Lamp.java'), { name: 'Lamp', offset: LAMP.indexOf('Lamp') });
  assert.equal(onlyType(PAIR, '/x/One.java'), undefined); assert.equal(onlyType(LAMP, '/x/Lantern.java'), undefined); assert.equal(onlyType('package demo;\n', '/x/package-info.java'), undefined);
  assert.equal(onlyType('class Box { class Lid {} }\n', '/x/Box.java').name, 'Box');
});

test('the page of a file tells its path, size, type and times', () => {
  assert.deepEqual([12, 999, 1110, 2_345_678].map(sizeText), ['12 B', '999 B', '1.11 kB', '2.35 MB']);
  const page = filePage({ uri: uriOf('/x/notes.txt'), name: 'notes.txt', status: { size: 12, mtime: new Date(2026, 11, 14, 18, 29).getTime(), ctime: 0 } }, { type: 'Plain Text', where: 'again' });
  assert.deepEqual(page.definition, ['/x/notes.txt']); assert.deepEqual(page.content.map(line => line.c[0].c[0] + line.c[1]), ['Size: 12 B', 'Type: Plain Text', 'Modified: 2026-12-14 18:29']); assert.equal(page.place.text, 'again');
});

test('the lists of a row are those of the original', () => {
  const labels = kind => refactorRows(kind).map(([label]) => label);
  assert.deepEqual(labels('java'), ['Rename…', 'Inline…', 'Move Classes…', 'Copy Class…', 'Safe Delete…']); assert.deepEqual(labels('file'), ['Rename…', 'Move File…', 'Copy File…', 'Safe Delete…']);
  assert.deepEqual(labels('package'), ['Rename…', 'Move Package or Directory…', 'Copy Classes…']); assert.deepEqual(labels('folder'), ['Rename…', 'Move Directory…', 'Copy Classes…']); assert.equal(labels('class').length, 14);
  const off = given => selectRows(given).filter(([, , run]) => !run).map(([label]) => label);
  assert.deepEqual(off({ isChanged: false }), ['Bookmarks', 'Coverage', 'Commit', 'Web Browser', 'Maven']); assert.ok(!off({ isChanged: true }).includes('Commit')); assert.ok(off({ isDirectory: true }).includes('File Structure'));
});

function host(folder, { focus, answers = {} } = {}) {
  const commands = new Map(), sent = [], errors = [];
  const vscode = { FileType: { File: 1, Directory: 2 }, Uri: { parse: text => uriOf(path.normalize(text.replace('file:///', ''))), joinPath: (uri, up) => uriOf(path.join(uri.fsPath, up)) }, extensions: { all: [] },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, ...args) => { if (id === 'rocketbrain.desktop.projectFocus') return focus?.toString(); sent.push([id, ...args]); return answers[id]; } },
    window: { tabGroups: { all: [] }, showErrorMessage: text => errors.push(text), showTextDocument: async (document, given) => { sent.push(['show', path.basename(document.uri.fsPath), given]); } },
    workspace: { fs: { stat: async uri => { const found = await fs.stat(uri.fsPath); return { type: found.isDirectory() ? 2 : 1, size: found.size, mtime: found.mtimeMs, ctime: found.ctimeMs }; } }, openTextDocument: async uri => { const text = await fs.readFile(uri.fsPath, 'utf8'); return { uri, getText: () => text }; } } };
  const called = [], note = name => (...args) => { called.push([name, ...args]); };
  const own = registerRowKeys(vscode, { java: { workbench: { getSnapshot: () => ({ projects: [{ sourceRoots: [{ path: path.join(folder.root, 'src') }, { path: path.join(folder.root, 'src', 'resources') }] }] }) }, quickDefinition: { showRow: note('definition') }, codeInformation: { showRow: note('documentation') } },
    usages: { showRowPopup: note('usages'), showRowSettings: note('settings') }, hierarchy: { start: note('hierarchy') }, refactorings: { runAt: note('refactoring'), related: note('related') } });
  return { commands, sent, errors, called, own, press: (name, ...args) => commands.get(ROW + name)(...args) };
}

test('a key works on the class of the row with the focus', async t => {
  const folder = await project(t, { 'src/demo/Lamp.java': LAMP, 'src/demo/Pair.java': PAIR, 'src/demo/notes.txt': 'x' }), lamp = folder.uri('src/demo/Lamp.java'), app = host(folder, { focus: lamp });
  await app.press('typeHierarchy'); await app.press('callHierarchy'); await app.press('changeSignature'); await app.press('definition'); await app.press('related'); await app.press('showUsages');
  assert.deepEqual(app.called.map(([name, first]) => [name, typeof first === 'string' ? first : first.kind ?? path.basename(first.fsPath)]), [['hierarchy', 'type'], ['hierarchy', 'call'], ['refactoring', 'signature'], ['definition', 'Lamp.java'], ['related', 'class'], ['usages', 'class']]);
  assert.deepEqual(app.called[0][3], { line: 2, character: 13 }); assert.equal(app.called[3][2], LAMP.indexOf('Lamp'));
  app.called.length = 0; for (const name of ['typeHierarchy', 'callHierarchy', 'changeSignature', 'related']) { await app.press(name, folder.uri('src/demo/Pair.java')); await app.press(name, folder.uri('src/demo')); } assert.deepEqual(app.called, [], 'a file of two classes and a folder have none');
  await app.press('definition', folder.uri('src/demo/notes.txt')); assert.equal(app.called[0][2], undefined, 'the whole file'); await app.press('definition', folder.uri('src/demo')); assert.equal(app.called.length, 1);
  await app.press('showSource'); assert.deepEqual(app.sent.at(-1), ['show', 'Lamp.java', { preview: false, preserveFocus: true }]); assert.deepEqual(app.errors, []); app.own.dispose(); assert.equal(app.commands.size, 0);
});

test('what is chosen in a list runs on the row', async t => {
  const folder = await project(t, { 'src/demo/Lamp.java': LAMP }), lamp = folder.uri('src/demo/Lamp.java'), choose = 'rocketbrain.desktop.refactoring.choose', answers = { [choose]: 1 }, app = host(folder, { focus: lamp, answers });
  await app.press('refactorThis'); assert.equal(app.sent[0][1].row, true); assert.deepEqual(app.sent[0][1].rows.map(row => row.line === true), [false, false, true, false, false, true, true, false, false, true, false, true, false, true]); assert.equal(app.sent[0][1].rows[2].title, 'Extract/Introduce'); assert.deepEqual(app.called[0].slice(0, 2), ['refactoring', 'signature']);
  answers[choose] = 0; await app.press('refactorThis'); assert.equal(app.sent.at(-1)[0], 'rocketbrain.project.rename'); assert.equal(app.sent.at(-1)[1].resourceUri.fsPath, lamp.fsPath);
  answers[choose] = 8; await app.press('selectIn'); assert.deepEqual(app.sent.at(-1), ['workbench.action.terminal.newWithCwd', { cwd: path.dirname(lamp.fsPath) }]); answers[choose] = undefined; const before = app.sent.length; await app.press('selectIn'); assert.equal(app.sent.length, before + 1, 'Escape chooses nothing');
  await app.press('bookmarkWith', '3'); assert.equal(app.sent.at(-1)[2], '3'); await app.press('addToGit'); assert.notEqual(app.sent.at(-1)[0], 'rocketbrain.desktop.git'); await app.press('addToGit', folder.uri('src/demo')); assert.deepEqual(app.sent.at(-1).slice(0, 2), ['rocketbrain.desktop.git', 'addFolder']);
});

test('class names are read once, again after a change, and late names come later', async t => {
  const folder = await project(t, { 'Lamp.java': LAMP, 'Pair.java': PAIR, 'package-info.java': 'package demo;' }), listeners = []; let reads = 0, changes = 0, slow = 0;
  const vscode = { workspace: { textDocuments: [], onDidChangeTextDocument: run => { listeners.push(run); return { dispose() { listeners.length = 0; } }; } } };
  const read = { stat: file => fs.stat(file), readFile: async (file, kind) => { reads++; if (slow) await wait(slow); return fs.readFile(file, kind); } }, names = createClassNames(vscode, () => { changes++; }, { read, soon: 60 }), lamp = folder.uri('Lamp.java');
  assert.equal(await names.nameOf(lamp), 'Lamp'); assert.equal(await names.nameOf(lamp), 'Lamp'); assert.equal(await names.nameOf(folder.uri('Pair.java')), undefined); assert.equal(await names.nameOf(folder.uri('package-info.java')), undefined); assert.equal(reads, 2);
  const typed = text => listeners[0]({ document: { uri: lamp, isClosed: false, getText: () => text } }); typed(LAMP.replace('level', 'light')); await wait(320); assert.equal(changes, 0, 'the row stays the same'); typed(LAMP + 'class Shade {}\n'); await wait(320); assert.equal(changes, 1);
  await fs.writeFile(lamp.fsPath, LAMP + '\nclass Shade {}\n'); assert.equal(await names.nameOf(lamp), undefined);
  slow = 150; await fs.writeFile(lamp.fsPath, LAMP); assert.equal(await names.nameOf(lamp), undefined, 'the file name stands in'); await wait(500); assert.equal(changes, 2); assert.equal(await names.nameOf(lamp), 'Lamp'); names.dispose(); assert.equal(listeners.length, 0);
});

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>${readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench"><div class="monaco-list" tabindex="0" style="position:absolute;left:40px;top:60px;width:300px"><div class="monaco-list-row focused" style="height:24px"><div class="custom-view-tree-node-item-icon" style="width:16px;height:16px;margin-left:30px"></div>Lamp</div></div></div>`);
  const entry = `export * from './rocketbrainTreeKeys.js'; export { chooseNumbered } from './rocketbrainRefactoring.js'; export { showRecordedMenu, treeRowPlace } from './rocketbrainToolWindowLayouts.js';`;
  const registry = { name: 'registry', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, given => ({ path: given.path, namespace: 'outside' })); build.onLoad({ filter: /.*/, namespace: 'outside' }, () => ({ contents: 'module.exports = new Proxy({}, { get: () => ({ registerCommand: () => ({ dispose() {} }) }) });' })); } };
  await page.addScriptTag({ content: (await esbuild.build({ stdin: { contents: entry, resolveDir: workbench, loader: 'ts' }, plugins: [registry], bundle: true, write: false, format: 'iife', globalName: 'made', logLevel: 'silent' })).outputFiles[0].text });
  return { page, errors };
}
test('the quick actions have numbers and open their lists with them', { skip: runtime.skip }, async t => {
  const { page, errors } = await open(t);
  await page.evaluate(() => {
    document.querySelector('.monaco-list').focus(); window.done = []; const option = (id, label, checked = false, enabled = true) => ({ id, label, checked, enabled });
    const options = { viewMode: 'project', groups: { behavior: [option('previewTab', 'Enable Preview Tab')], appearance: [option('members', 'Members'), option('excludedFiles', 'Excluded Files', true)], sortBy: [option('name', 'Name', true), option('type', 'Type')] } };
    const root = document.querySelector('.monaco-workbench'), row = made.treeRowPlace(root);
    made.showRecordedMenu(root, { x: row.left, y: row.bottom + 2 }, 'Quick Actions', made.projectQuickActions(options, [{ id: 'project', label: 'Project' }, { id: 'packages', label: 'Packages' }], 'project', { view: id => done.push(id), option: (...args) => done.push(args.join()), nesting: () => done.push('nesting'), scopes: () => done.push('scopes') }));
  });
  const menu = page.locator('.rb-tool-window-context-menu'), top = await menu.evaluate(element => [...element.querySelectorAll(':scope > .rb-tool-window-context-item, :scope > .rb-tool-window-context-parent > .rb-tool-window-context-item')].map(item => item.textContent)); assert.deepEqual(top, ['1Change View', '2Behavior', '3Appearance', '4Sort By', '5Edit Scopes…']);
  const box = await menu.boundingBox(); assert.ok(Math.abs(box.x - 70) < 2 && Math.abs(box.y - 86) < 2, JSON.stringify(box));
  await page.keyboard.press('3'); assert.equal(await page.evaluate(() => document.activeElement.textContent), '1Show Members'); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'quick-actions.png') });
  assert.equal(await page.getByText('Show Visibility Icons').isDisabled(), true, 'the window has no such option'); await page.keyboard.press('2'); assert.deepEqual(await page.evaluate(() => done), ['appearance,excludedFiles,true']); assert.deepEqual(errors, []);
});

test('the keys of a bookmark are typed, chosen with the arrows or double-clicked', { skip: runtime.skip }, async t => {
  const { page, errors } = await open(t), start = request => page.evaluate(request => {
    const root = document.querySelector('.monaco-workbench'), list = document.querySelector('.monaco-list'); list.focus(); const row = made.treeRowPlace(root); window.answer = 'waiting';
    void made.showBookmarkKeys(root, { x: row.left, y: row.bottom + 2, top: row.top }, request, row.back).answer.then(value => { window.answer = value ?? 'nothing'; });
  }, request), answer = () => page.evaluate(() => [window.answer, document.activeElement.className]);
  await start({ used: ['3', 'B'], current: 'B', description: 'a lamp' }); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'bookmark-keys.png') });
  assert.equal(await page.locator('[aria-selected="true"]').textContent(), 'B'); for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft']) await page.keyboard.press(key);
  assert.equal(await page.locator('[aria-selected="true"]').textContent(), '8', 'the gap under 9 stops there'); await page.keyboard.press('Tab'); await page.keyboard.press('Control+a'); await page.keyboard.type('b7 '); await page.keyboard.press('Enter'); assert.deepEqual(await answer(), [{ key: '8', description: 'b7' }, 'monaco-list']);
  await start({}); await page.keyboard.press('k'); assert.deepEqual((await answer())[0], { key: 'K', description: '' }); await start({}); await page.getByRole('option', { name: 'Z' }).dblclick(); assert.equal((await answer())[0].key, 'Z'); await start({}); await page.keyboard.press('Escape'); assert.equal((await answer())[0], 'nothing'); assert.deepEqual(errors, []);
});

test('a list below a row has its signs, its numbers and its letter', { skip: runtime.skip }, async t => {
  const { page, errors } = await open(t), rows = selectRows({ isChanged: false }).map(([label, icon, run], index) => ({ label, icon: icon ?? 'blank', off: !run, ...index === 10 ? { sign: 'A', mnemonic: 'a' } : {} }));
  const start = () => page.evaluate(rows => { document.querySelector('.monaco-list').focus(); const root = document.querySelector('.monaco-workbench'), row = made.treeRowPlace(root); window.answer = 'waiting'; void made.chooseNumbered(root, { x: row.left, top: row.top, y: row.bottom + 2 }, 'Select In', rows, row.back).answer.then(value => { window.answer = value ?? 'nothing'; }); }, rows);
  await start(); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'select-in.png') }); assert.equal(await page.locator('.rb-numbered-row').nth(10).textContent(), 'AMaven'); assert.equal(await page.locator('.rb-numbered-icon').count(), 11);
  await page.keyboard.press('2'); assert.equal(await page.evaluate(() => answer), 'waiting', 'a row that is off'); await page.keyboard.press('9'); assert.deepEqual(await page.evaluate(() => [answer, document.activeElement.className]), [8, 'monaco-list']); assert.deepEqual(errors, []);
});

test('Refactor This of Database Explorer stands in the middle of the frame', { skip: runtime.skip }, async t => {
  const { page, errors } = await open(t);
  await page.evaluate(() => { const root = document.querySelector('.monaco-workbench'); void made.chooseNumbered(root, { x: 10, top: 40, y: 62 }, 'Refactor This', [{ label: 'Rename…' }], () => {}, false, { isMiddle: true }); });
  const box = await page.locator('.rb-numbered').boundingBox(), view = page.viewportSize();
  assert.ok(Math.abs(box.x + box.width / 2 - view.width / 2) <= 1 && Math.abs(box.y + box.height / 2 - view.height / 2) <= 1, JSON.stringify(box)); assert.deepEqual(errors, []);
});
