'use strict';

// The auto-import hint over a Java class name (desktop/workbench/rocketbrainImportHint.ts) with the Class to Import list
// (rocketbrainTargetList.ts), in a page with a stand-in for the editor.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
const contents = `export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };
export const MenuRegistry = { addCommand(item) { (globalThis.rbMenu ??= {})[item.id] = item; return { dispose() { delete globalThis.rbMenu[item.id]; } }; } };
export const ContextKeyExpr = { deserialize: text => text };`;
const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'editorHoverWidget-background': '#2b2d30', 'editorHoverWidget-border': '#43454a', 'textLink-foreground': '#548af7',
  'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'editor-background': '#191a1c', descriptionForeground: '#868a91' };
const items = [
  { line: 4, character: 8, end: 12, name: 'List', candidates: ['java.util.List', 'java.awt.List'] },
  { line: 5, character: 8, end: 12, name: 'Path', candidates: ['java.nio.file.Path'] },
  { line: 7, character: 8, end: 12, name: 'Date', candidates: ['java.util.Date', 'java.sql.Date'] },
];

async function open(t) {
  const started = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => started.close());
  const page = await started.newPage({ viewport: { width: 900, height: 500 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#191a1c}.monaco-workbench{height:500px;font:13px sans-serif;color:var(--vscode-foreground)}</style><div class="monaco-workbench rb-workbench"><div id="editor" style="position:absolute;left:100px;top:50px;width:600px;height:300px"><textarea style="width:100%;height:100%"></textarea></div></div>`);
  const { outputFiles } = await esbuild.build({ stdin: { contents: "export * from './rocketbrainImportHint.ts'; export { showTargetList } from './rocketbrainTargetList.ts';", resolveDir: workbench, loader: 'ts' },
    plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'made' });
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(initial => {
    const root = document.querySelector('.monaco-workbench'), node = document.querySelector('#editor'), area = node.querySelector('textarea'), listeners = {};
    const on = kind => run => { (listeners[kind] ??= []).push(run); return { dispose() { listeners[kind] = listeners[kind].filter(item => item !== run); } }; };
    Object.assign(window, { items: initial, version: 1, language: 'java', enabled: true, caret: { lineNumber: 1, column: 1 }, calls: [], marks: [], popups: [], reached: 0, fire: (kind, ...args) => (listeners[kind] ?? []).forEach(run => run(...args)) });
    const model = { uri: { toString: () => 'file:///p/Imports.java' }, getLanguageId: () => language, getVersionId: () => version };
    Object.assign(window, { done: [], scrolled: 0 });
    window.editor = { popUndoStop: () => { done.push('pop'); return true; }, pushUndoStop: () => { done.push('push'); return true; }, executeEdits: (source, edits) => { done.push([source, edits]); caret = { ...caret, lineNumber: caret.lineNumber + window.more }; return true; },
      getScrollTop: () => scrolled, setScrollTop: value => { scrolled = value; }, getTopForLineNumber: line => (line - 1) * 20, getModel: () => model, getPosition: () => caret, getDomNode: () => window.dom ?? node, getVisibleRanges: () => [{ startLineNumber: 1, endLineNumber: 14 }],
      getScrolledVisiblePosition: at => ({ top: (at.lineNumber - 1) * 20, left: 60 + (at.column - 1) * 8, height: 20 }), hasTextFocus: () => (window.dom ?? node).contains(document.activeElement),
      createDecorationsCollection: () => ({ set: value => { marks = value; }, clear: () => { marks = []; } }),
      onDidChangeCursorPosition: on('cursor'), onDidChangeModelContent: on('content'), onDidScrollChange: on('scroll'), onDidLayoutChange: on('layout'), onDidChangeModel: on('model'), onDidDispose: on('dispose') };
    window.addEventListener('keydown', event => { if (event.key === 'Enter') reached++; });
    const run = async (command, argument) => {
      calls.push([command, argument]);
      if (command === 'rocketbrain.java.importHint.candidates') return { version: window.lag ? version - 1 : version, items };
      if (command === 'rocketbrain.java.importHint.places') return argument.names.map(() => ({ where: '< 21 >', isLibrary: true }));
      if (command === 'rocketbrain.desktop.targets.choose') { const box = node.getBoundingClientRect(); return made.showTargetList(root, { left: box.left + 60, top: box.top + 120, bottom: box.top + 140 }, argument).answer; }
      if (command === 'rocketbrain.java.importHint.apply') return true;
      return undefined;
    };
    window.hint = made.connectImportHint({ root, editor: () => editor, enabled: () => enabled, statics: () => window.statics !== false, run, popups: on => popups.push(on) });
    area.focus();
  }, items);
  const look = () => page.evaluate(() => {
    const box = document.querySelector('.rb-import-hint'); if (!box || box.hidden) return undefined; const { left, top, width, height } = box.getBoundingClientRect();
    return { text: [...box.children].map(part => part.textContent).join(' | '), at: [left, top, width, height].map(Math.round), below: box.classList.contains('rb-import-hint-below') };
  });
  // A timer of the page: on a busy computer it is late together with those of the hint, and comes after them.
  const settle = () => page.evaluate(() => new Promise(resolve => setTimeout(() => requestAnimationFrame(() => setTimeout(resolve, 0)), 400)));
  const applied = () => page.evaluate(() => calls.filter(([command]) => command === 'rocketbrain.java.importHint.apply').map(([, argument]) => argument));
  return { page, look, settle, applied, shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('the name that gets the hint', browser, async t => {
  const { page } = await open(t);
  const choose = (caret, skipped = []) => page.evaluate(([caretAt, away, all]) => made.importHintChoice(all, caretAt, item => away.includes(item.name))?.name, [caret, skipped, items]);
  // One on the caret line first; otherwise the nearest with only one class, then the nearest.
  assert.equal(await choose({ line: 4, character: 0 }), 'List');
  assert.equal(await choose({ line: 0, character: 0 }), 'Path');
  assert.equal(await choose({ line: 6, character: 3 }), 'Path');
  assert.equal(await choose({ line: 9, character: 0 }, ['Path']), 'Date');
  assert.equal(await choose({ line: 0, character: 0 }, ['Path']), 'List');
  assert.equal(await choose({ line: 0, character: 0 }, ['Path', 'List', 'Date']), undefined);
});

test('the hint over the name, the import with Alt+Enter and the link, and Escape', browser, async t => {
  const { page, look, settle, applied, shot } = await open(t); await settle();
  const first = await look(); await shot('import-hint-path');
  assert.equal(first.text, 'Import class… | java.nio.file.Path? | Alt+Enter');
  // Above line 6, its point at the first letter of Path: the editor starts at 100, Path at 60 + 8 × 8.
  assert.equal(first.at[0], 100 + 60 + 64 - 18); assert.equal(first.at[1] + first.at[3] + 8, 50 + 5 * 20); assert.equal(first.below, false);
  assert.deepEqual(await page.evaluate(() => marks.map(mark => [mark.range.startLineNumber, mark.range.startColumn, mark.range.endColumn, mark.options.inlineClassName])), [[6, 9, 13, 'rb-import-hint-ref']]);
  // Alt+Enter imports it although the caret is elsewhere; Code OSS does not see the key.
  await page.keyboard.press('Alt+Enter'); await settle();
  assert.deepEqual(await applied(), [{ uri: 'file:///p/Imports.java', line: 5, character: 8, end: 12, fqn: 'java.nio.file.Path' }]);
  assert.equal(await page.evaluate(() => reached), 0);
  // Escape puts the hint away for that name; the next one comes with the next question.
  assert.equal((await look()).text, 'Import class… | java.nio.file.Path? | Alt+Enter');
  await page.keyboard.press('Escape'); assert.equal(await look(), undefined); assert.deepEqual(await page.evaluate(() => marks), []);
  await page.evaluate(() => fire('cursor')); await settle(); assert.equal((await look()).text, 'Import class… | java.util.List? | Alt+Enter');
  // The link imports the class it names, also when there are more.
  await page.click('.rb-import-hint-link'); await settle();
  assert.deepEqual((await applied()).at(-1), { uri: 'file:///p/Imports.java', line: 4, character: 8, end: 12, fqn: 'java.util.List' });
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('textarea')), true);
  // A change of the file brings back what Escape put away.
  await page.keyboard.press('Escape'); await page.evaluate(() => { version = 2; fire('content'); }); await settle();
  assert.equal((await look()).text, 'Import class… | java.nio.file.Path? | Alt+Enter');
  // Alt+Enter without the hint is Code OSS's own again.
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.evaluate(() => { items = []; fire('cursor'); }); await settle(); const before = await page.evaluate(() => reached);
  await page.keyboard.press('Alt+Enter'); assert.equal(await page.evaluate(() => reached), before + 1);
});

test('Alt+Enter still imports after the editor shows another file on a new node', browser, async t => {
  const { page, look, settle, applied } = await open(t); await settle();
  // Code OSS keeps the editor but draws a new node for the next file; the keys of the old node are not listened to any more.
  await page.evaluate(() => {
    const old = document.querySelector('#editor'), next = old.cloneNode(true); next.id = 'editor-next'; old.after(next); old.style.visibility = 'hidden';
    window.dom = next; next.querySelector('textarea').focus(); fire('model');
  });
  await settle(); assert.equal((await look()).text, 'Import class… | java.nio.file.Path? | Alt+Enter');
  await page.keyboard.press('Alt+Enter'); await settle();
  assert.deepEqual(await applied(), [{ uri: 'file:///p/Imports.java', line: 5, character: 8, end: 12, fqn: 'java.nio.file.Path' }]);
  assert.equal(await page.evaluate(() => reached), 0);
  // The old node, when it has the keys again, is Code OSS's own.
  await page.evaluate(() => { const old = document.querySelector('#editor'); old.style.visibility = ''; old.querySelector('textarea').focus(); });
  await page.keyboard.press('Alt+Enter'); assert.equal(await page.evaluate(() => reached), 1);
});

test('Class to Import lists the classes when there are more, and closing it puts the hint away', browser, async t => {
  const { page, look, settle, applied, shot } = await open(t);
  await page.evaluate(() => { items = items.filter(item => item.name === 'Date'); caret = { lineNumber: 8, column: 3 }; fire('cursor'); }); await settle();
  assert.equal((await look()).text, 'Import class… | java.util.Date? | Alt+Enter');
  await page.keyboard.press('Alt+Enter'); await page.waitForSelector('.rb-vision-choose'); await shot('import-hint-list');
  const list = await page.evaluate(() => { const box = document.querySelector('.rb-vision-choose'); return { title: box.querySelector('.rb-vision-choose-title').textContent, find: !!box.querySelector('.rb-vision-choose-all'),
    rows: [...box.querySelectorAll('.rb-vision-choose-row')].map(row => [...row.children].map(part => part.textContent).filter(Boolean).join(' ')) }; });
  assert.deepEqual(list, { title: 'Class to Import', find: false, rows: ['Date (of java.util) < 21 >', 'Date (of java.sql) < 21 >'] });
  assert.equal(await look(), undefined);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await settle();
  assert.deepEqual((await applied()).at(-1), { uri: 'file:///p/Imports.java', line: 7, character: 8, end: 12, fqn: 'java.sql.Date' });
  // Closed without a choice, the hint of the name stays away, also with the caret on its line.
  await page.evaluate(() => fire('cursor')); await settle(); await page.keyboard.press('Alt+Enter'); await page.waitForSelector('.rb-vision-choose'); await page.keyboard.press('Escape'); await settle();
  assert.equal(await page.evaluate(() => document.querySelector('.rb-vision-choose')), null);
  await page.evaluate(() => fire('cursor')); await settle(); assert.equal(await look(), undefined); assert.equal((await applied()).length, 1);
});

test('a static method and a static field have a hint of their own', browser, async t => {
  const { page, look, settle, applied, shot } = await open(t);
  await page.evaluate(() => { items = [{ line: 3, character: 15, end: 24, name: 'shelfName', kind: 'method', candidates: ['more.Shelf.shelfName'] }, { line: 5, character: 12, end: 17, name: 'LIMIT', kind: 'constant', candidates: ['other.Ledger.LIMIT', 'more.Shelf.LIMIT'] }]; caret = { lineNumber: 4, column: 20 }; fire('cursor'); }); await settle();
  assert.equal((await look()).text, 'Import static method… | more.Shelf.shelfName()? | Alt+Enter'); await shot('import-hint-static'); await page.keyboard.press('Alt+Enter'); await settle(); assert.deepEqual(await applied(), [{ uri: 'file:///p/Imports.java', line: 3, character: 15, end: 24, fqn: 'more.Shelf.shelfName' }]);
  await page.evaluate(() => { caret = { lineNumber: 6, column: 14 }; fire('cursor'); }); await settle(); assert.equal((await look()).text, 'Import static constant… | other.Ledger.LIMIT? | Alt+Enter');
  await page.keyboard.press('Alt+Enter'); await page.waitForSelector('.rb-vision-choose'); assert.equal(await page.locator('.rb-vision-choose-title').textContent(), 'Constant to Import'); assert.deepEqual(await page.locator('.rb-vision-choose-row').evaluateAll(rows => rows.map(row => [...row.children].map(part => part.textContent).filter(Boolean).slice(0, 2).join(' '))), ['LIMIT (of other.Ledger)', 'LIMIT (of more.Shelf)']);
  assert.deepEqual(await page.evaluate(() => calls.filter(([command]) => command.endsWith('.places')).at(-1)[1].names), ['other.Ledger', 'more.Shelf']); await page.keyboard.press('Escape');
  // Each kind has its box in the settings.
  assert.deepEqual(await page.evaluate(() => calls.find(([command]) => command.endsWith('.candidates'))[1].kinds), ['class', 'static']);
  await page.evaluate(() => { window.statics = false; hint.refresh(); }); await settle(); assert.deepEqual(await page.evaluate(() => calls.filter(([command]) => command.endsWith('.candidates')).at(-1)[1].kinds), ['class']);
  await page.evaluate(() => { enabled = false; hint.refresh(); }); await settle(); assert.equal(await look(), undefined);
});

test('a class or its package can be left out from the arrow of its row', browser, async t => {
  const { page, settle, applied, shot } = await open(t); await page.evaluate(() => { items = items.filter(item => item.name === 'Date'); caret = { lineNumber: 8, column: 3 }; fire('cursor'); }); await settle();
  await page.keyboard.press('Alt+Enter'); await page.waitForSelector('.rb-vision-choose'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.rb-vision-choose-beside'); await shot('import-hint-exclude');
  const beside = () => page.locator('.rb-vision-choose-beside .rb-vision-choose-row').evaluateAll(rows => rows.map(row => [row.textContent, row.getAttribute('aria-selected')])); assert.deepEqual(await beside(), [["Exclude 'java.sql.Date' from auto-import", 'true'], ["Exclude 'java.sql' from auto-import", 'false']]);
  // Left goes back to the classes, and so does Escape: the list stays.
  await page.keyboard.press('ArrowLeft'); assert.deepEqual(await beside(), []); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Escape'); assert.deepEqual(await beside(), []); assert.equal(await page.locator('.rb-vision-choose').count(), 1);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await settle();
  assert.deepEqual(await page.evaluate(() => calls.find(([command]) => command === 'rocketbrain.desktop.settingsDialog')[1]), { page: 'editor-auto-import', settingKey: 'rocketbrain.java.autoImport.exclude', added: 'java.sql' }); assert.deepEqual(await applied(), []); assert.equal(await page.locator('.rb-vision-choose').count(), 0);
  // The mouse opens it with the arrow.
  await page.evaluate(() => fire('content')); await settle(); await page.keyboard.press('Alt+Enter'); await page.waitForSelector('.rb-vision-choose'); await page.locator('.rb-vision-choose-more').first().click(); assert.equal((await beside())[0][0], "Exclude 'java.util.Date' from auto-import"); await page.locator('.rb-vision-choose-beside .rb-vision-choose-row').first().click(); await settle();
  assert.equal(await page.evaluate(() => calls.filter(([command]) => command === 'rocketbrain.desktop.settingsDialog').at(-1)[1].added), 'java.util.Date'); assert.deepEqual(await page.evaluate(() => made.excludableNames('java.awt.event.MouseEvent')), require('../src/java/auto-import').excludable('java.awt.event.MouseEvent'));
});

test('imports that come by themselves join the change before them and leave the lines where one sees them', browser, async t => {
  const { page } = await open(t), edit = request => page.evaluate(value => { done.length = 0; const answer = rbCommands['rocketbrain.desktop.importHint.edit']({}, value); return { answer, done: [...done], top: scrolled }; }, request), edits = [{ from: [1, 0], to: [1, 0], text: 'import java.util.List;\n\n' }];
  await page.evaluate(() => { window.more = 2; scrolled = 100; caret = { lineNumber: 10, column: 3 }; }); const made = ['rocketbrain.imports', [{ range: { startLineNumber: 2, startColumn: 1, endLineNumber: 2, endColumn: 1 }, text: 'import java.util.List;\n\n' }]];
  assert.deepEqual(await edit({ uri: 'file:///p/Imports.java', version: 1, edits, joins: true }), { answer: true, done: ['pop', made, 'push'], top: 140 }); assert.deepEqual((await edit({ uri: 'file:///p/Imports.java', version: 1, edits })).done.map(item => typeof item === 'string' ? item : 'edit'), ['push', 'edit', 'push']);
  // At the top of the file the new lines come into sight.
  await page.evaluate(() => { scrolled = 0; }); assert.equal((await edit({ uri: 'file:///p/Imports.java', version: 1, edits, joins: true })).top, 0);
  for (const other of [{ version: 2 }, { uri: 'file:///p/Other.java' }, { edits: undefined }]) assert.deepEqual(await edit({ uri: 'file:///p/Imports.java', version: 1, edits, ...other }), { answer: false, done: [], top: 0 });
});

test('the names that are left out stand in a list, each for the IDE or for the project', browser, async t => {
  const { page, shot } = await open(t); await page.evaluate(() => {
    window.names = { ide: ['java.awt'], project: ['org.x'] }; window.place = {}; const host = { label: 'Excluded', height: 115, usable: true, hasProject: true, value: () => names, stage: next => { names = next; } }; window.box = made.createExcludedNames(document, place, host); box.style.cssText += ';position:absolute;left:20px;top:250px;width:420px'; document.querySelector('.monaco-workbench').append(box);
  });
  const rows = () => page.locator('.rb-ex-row').evaluateAll(all => all.map(row => [row.querySelector('.rb-ex-name').textContent, row.querySelector('select').value, row.getAttribute('aria-selected')])), names = () => page.evaluate(() => names), list = page.getByRole('listbox', { name: 'Excluded' }); assert.deepEqual(await rows(), [['java.awt', 'IDE', 'false'], ['org.x', 'Project', 'false']]); await shot('excluded-names');
  assert.ok(await page.getByRole('button', { name: 'Remove' }).isDisabled());
  await page.getByRole('button', { name: 'Add' }).click(); await page.getByLabel('New entry in Excluded').fill('java.sql.*'); await page.keyboard.press('Enter'); assert.deepEqual(await names(), { ide: ['java.awt', 'java.sql.*'], project: ['org.x'] }); assert.deepEqual((await rows())[1], ['java.sql.*', 'IDE', 'true']);
  // Escape and a name that is there already change nothing.
  await page.getByRole('button', { name: 'Add' }).click(); await page.keyboard.type('com.y'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Add' }).click(); await page.keyboard.type('java.awt'); await page.keyboard.press('Enter'); assert.equal((await rows()).length, 3);
  await page.getByLabel('Where java.awt is left out').selectOption('Project'); assert.deepEqual(await names(), { ide: ['java.sql.*'], project: ['org.x', 'java.awt'] }); assert.deepEqual((await rows()).at(-1), ['java.awt', 'Project', 'true']);
  await list.press('ArrowUp'); assert.equal((await rows())[1][2], 'true'); await list.press('F2'); await page.getByLabel('Changed entry in Excluded').fill('org.z'); await page.keyboard.press('Enter'); assert.deepEqual((await names()).project, ['org.z', 'java.awt']); await list.press('Delete'); assert.deepEqual((await names()).project, ['java.awt']);
  await page.locator('.rb-ex-name', { hasText: 'java.sql' }).dblclick(); assert.equal(await page.getByLabel('Changed entry in Excluded').inputValue(), 'java.sql.*'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Remove' }).click(); assert.deepEqual(await names(), { ide: [], project: ['java.awt'] });
});

test('Show Import Popups, the setting, other files and answers that came too late', browser, async t => {
  const { page, look, settle } = await open(t); await settle();
  assert.deepEqual(await page.evaluate(() => rbMenu['rocketbrain.desktop.editor.importPopups']), { id: 'rocketbrain.desktop.editor.importPopups', title: 'Show Import Popups', precondition: 'editorIsOpen', toggled: 'rocketbrain.view.importPopups' });
  assert.ok(await look());
  await page.evaluate(() => rbCommands['rocketbrain.desktop.editor.importPopups']()); assert.equal(await look(), undefined); assert.equal(await page.evaluate(() => popups.at(-1)), false);
  await page.evaluate(() => fire('cursor')); await settle(); assert.equal(await look(), undefined);
  await page.evaluate(() => rbCommands['rocketbrain.desktop.editor.importPopups']()); await settle(); assert.ok(await look()); assert.equal(await page.evaluate(() => popups.at(-1)), true);
  // Turned off in Settings, or a file that is not Java.
  await page.evaluate(() => { enabled = window.statics = false; hint.refresh(); }); await settle(); assert.equal(await look(), undefined);
  await page.evaluate(() => { enabled = true; language = 'sql'; hint.refresh(); }); await settle(); assert.equal(await look(), undefined);
  // An answer for another version of the file is dropped; a word about another file changes nothing.
  await page.evaluate(() => { language = 'java'; window.lag = true; hint.refresh(); }); await settle(); assert.equal(await look(), undefined);
  await page.evaluate(() => { window.lag = false; }); await settle();
  await page.evaluate(() => rbCommands['rocketbrain.desktop.importHint.refresh']({}, 'file:///p/Other.java')); await settle(); assert.equal(await look(), undefined);
  await page.evaluate(() => rbCommands['rocketbrain.desktop.importHint.refresh']({}, 'file:///p/Imports.java')); await settle(); assert.ok(await look());
  // Out of sight, the hint hides; below the line when there is no room above.
  await page.evaluate(() => { items = [{ line: 0, character: 6, end: 10, name: 'Path', candidates: ['java.nio.file.Path'] }]; caret = { lineNumber: 1, column: 1 }; fire('cursor'); }); await settle();
  const top = await look(); assert.equal(top.below, true); assert.equal(top.at[1], 50 + 20 + 8);
  await page.evaluate(() => { editor.getScrolledVisiblePosition = () => ({ top: -20, left: 60, height: 20 }); fire('scroll'); }); assert.equal(await look(), undefined);
  await page.evaluate(() => hint.dispose()); assert.equal(await page.evaluate(() => [document.querySelector('.rb-import-hint'), globalThis.rbCommands['rocketbrain.desktop.editor.importPopups'], rbMenu['rocketbrain.desktop.editor.importPopups']]).then(all => all.every(item => item === null || item === undefined)), true);
});
