'use strict';

// Structure and File Structure of a Java file (desktop/workbench/rocketbrainStructureWindow.ts) in a browser. The members come from
// src/java/structure-members-vscode.js with the answers of the real engine (test/helpers/java-structure.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { fixture, startStructure } = require('./helpers/java-structure');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'sideBar-background': '#2b2d30', 'panel-border': '#2b2d30', descriptionForeground: '#868a91', disabledForeground: '#5a5d63', focusBorder: '#3574f0', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#393b40',
  'toolbar-hoverBackground': '#393b40', 'button-background': '#3574f0', 'editorWidget-background': '#2b2d30', 'symbolIcon-classForeground': '#548af7', 'symbolIcon-methodForeground': '#c77dbb', 'symbolIcon-fieldForeground': '#e0a04a', 'charts-green': '#57965c' };
const contents = "export * from './rocketbrainStructureWindow'; export { showRecordedMenu, structureViewOptions } from './rocketbrainToolWindowLayouts';";
const LAMP = 'file:///shop/Lamp.java';

async function open(t, { saved = {}, state, follows = false, single = false } = {}) {
  const extension = startStructure(t, { state }), browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 760 }, locale: 'en-US' }), failures = [], css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  page.on('pageerror', error => failures.push(String(error))); t.after(() => assert.deepEqual(failures, []));
  await page.exposeFunction('askModel', (uri, options) => extension.service.model(uri, options));
  await page.setContent(`<!DOCTYPE html><style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:absolute;inset:0;display:flex"><div class="pane" style="width:420px"><div class="pane-body" style="height:740px"><div class="outline-tree">outline</div></div></div><textarea class="editor" style="flex:1"></textarea></div>`);
  const loose = "ICodeEditorService: 'editors', CommandsRegistry: { registerCommand: (id, run) => { (window.registry ??= {})[id] = run; return { dispose() { delete window.registry[id]; } }; } }";
  await page.addScriptTag({ content: await workbenchBundle(contents, 'made', { loose }) });
  await page.evaluate(({ saved, files, follows, single }) => {
    const root = document.querySelector('.monaco-workbench'), store = new Map(Object.entries(saved)), area = document.querySelector('.editor'), changed = new Set();
    window.commands = {}; window.seen = { ran: [], store, editor: 0, follows, single, isShown: true }; let front;
    window.editorOf = (uri, language = 'java', text = '') => {
      const on = { model: new Set(), language: new Set(), content: new Set(), cursor: new Set() }, listen = set => run => { set.add(run); return { dispose: () => set.delete(run) }; }; let place = { lineNumber: 1, column: 1 };
      const model = { uri: { path: uri.replace(/^\w+:\/\//u, ''), toString: () => uri }, getLanguageId: () => language, getValue: () => text };
      return { on, getModel: () => model, getPosition: () => place, setPosition(next) { place = next; for (const run of [...on.cursor]) run(); }, revealPositionInCenterIfOutsideViewport() {}, focus: () => area.focus(), onDidChangeModel: listen(on.model), onDidChangeModelLanguage: listen(on.language), onDidChangeModelContent: listen(on.content), onDidChangeCursorPosition: listen(on.cursor) };
    };
    window.editors = Object.fromEntries(Object.entries(files).map(([name]) => [name, editorOf(`file:///shop/${name}`)]));
    window.front = (next, isQuiet) => { front = next; if (!isQuiet) for (const run of [...changed]) run(); };
    front = editors['Lamp.java'];
    const run = async (id, ...args) => {
      if (id === 'rocketbrain.desktop.structure.connect') return registry[id]({ get: () => ({ getActiveCodeEditor: () => front }) });
      seen.ran.push([id, ...args]); if (id === 'rocketbrain.java.structure.model') return structuredClone(await askModel(...args) ?? undefined); return undefined;
    };
    window.structure = made.connectStructure({ root, run, command: (id, run) => { commands[id] = run; return { dispose() { delete commands[id]; } }; }, menu: (point, label, entries) => made.showRecordedMenu(root, point, label, entries), say: error => { throw error; },
      read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value), pane: () => seen.isShown ? document.querySelector('.pane-body') : undefined, editor: () => { seen.editor++; area.focus(); }, followsCaret: () => seen.follows, goesWithClick: () => seen.single,
      onDidChangeEditor: run => { changed.add(run); return { dispose: () => changed.delete(run) }; } }, { typed: 20, moved: 10, again: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60] });
  }, { saved, files: fixture.files, follows, single });
  const rows = () => page.locator('.rb-sw .rb-gitw-row').evaluateAll(list => list.map(row => `${' '.repeat(Number(row.getAttribute('aria-level')) - 1)}${row.getAttribute('aria-expanded') === 'true' ? 'v ' : row.getAttribute('aria-expanded') === 'false' ? '> ' : ''}${row.querySelector('.rb-sw-name').textContent}${row.querySelector('.rb-sw-tail')?.textContent ?? ''}`));
  const until = async (read, expected, what) => { let value; for (let count = 0; count < 150; count++) { value = await read(); if (JSON.stringify(value) === JSON.stringify(expected)) return; await page.waitForTimeout(20); } assert.deepEqual(value, expected, what); };
  return { page, extension, rows, settled: (expected, what) => until(rows, expected, what), until, seen: name => page.evaluate(name => seen[name], name), place: (name = 'Lamp.java') => page.evaluate(name => { const { lineNumber, column } = editors[name].getPosition(); return [lineNumber, column]; }, name),
    row: name => page.locator('.rb-sw .rb-gitw-row').filter({ has: page.locator(`.rb-sw-name:text-is(${JSON.stringify(name)})`) }), picked: () => page.locator('.rb-sw .rb-gitw-row[aria-selected="true"] .rb-sw-name').allTextContents(), choose: key => page.evaluate(key => made.structureViewOptions('java', {}, () => {}).find(row => row.title === key).run(), key),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

const inText = ['v Lamp', ' WATTS: int = 40', ' color: String', ' lit: boolean', ' sockets: int', ' Lamp(String)', ' getColor(): String', ' setColor(String): void', ' isLit(): boolean', ' pack(): void ↑Base', ' price(): int ↑Priced', ' count(List<Lamp>): int', ' sort(List<Lamp>): void', ' > Bulb', ' > Kind', ' > Switch'];

test('the rows of Structure: order, groups, inherited members, lambdas', async t => {
  const { structureRows, structureProperty, structureRowAt } = await pure(), { service } = startStructure(t), { rows } = await service.model(LAMP, { inherited: true, lambdas: true });
  const first = { alphabetically: false, kind: false, visibility: false, anonymous: false, fields: true, inherited: false, lambdas: false, nonPublic: true, defining: false, properties: false };
  const texts = (more, name = 'Lamp', isPopup) => { const found = structureRows(rows, { ...first, ...more }, isPopup)[0]; return (name === 'Lamp' ? found : found.rows.find(row => row.text === name)).rows.map(row => `${row.text}${row.pieces[1]?.text ?? ''}${row.rows ? ` [${row.rows.map(item => `${item.text}${item.pieces[1]?.text ?? ''}`).join(', ')}]` : ''}`); };
  assert.deepEqual(texts({}), inText.slice(1).map(text => text.trim().replace(/^> Bulb$/u, 'Bulb [glow: int, shine(): void]').replace(/^> Kind$/u, 'Kind [DESK, FLOOR]').replace(/^> Switch$/u, 'Switch [press(): void]')));
  assert.deepEqual(texts({ alphabetically: true, kind: true, fields: false }).map(text => text.split(' [')[0]), ['Bulb', 'Kind', 'Switch', 'Lamp(String)', 'count(List<Lamp>): int', 'getColor(): String', 'isLit(): boolean', 'pack(): void ↑Base', 'price(): int ↑Priced', 'setColor(String): void', 'sort(List<Lamp>): void']);
  assert.deepEqual(texts({ visibility: true }).map(text => text.split(/[ (:]/u)[0]), ['WATTS', 'getColor', 'setColor', 'isLit', 'pack', 'price', 'lit', 'sockets', 'Lamp', 'sort', 'Bulb', 'Kind', 'Switch', 'color', 'count']);
  assert.deepEqual(texts({ nonPublic: false }).map(text => text.split(/[ (:]/u)[0]), ['WATTS', 'getColor', 'setColor', 'isLit', 'pack', 'price']);
  // A property is a field with its getter or setter; lit is a boolean with isLit().
  assert.deepEqual(texts({ properties: true }).slice(0, 5), ['WATTS: int = 40', 'color: String [color: String, getColor(): String, setColor(String): void]', 'lit: boolean [lit: boolean, isLit(): boolean]', 'sockets: int', 'Lamp(String)']);
  assert.deepEqual(texts({ defining: true }).filter(text => /^(?:Base|Priced|Object)/u.test(text)), ['Base [pack(): void ↑Base]', 'Priced [price(): int ↑Priced]']);
  const above = texts({ inherited: true, defining: true }).filter(text => /^(?:Base|Priced|Object)/u.test(text)); assert.equal(above.length, 5, 'those that are taken over and those that are only there stand apart'); assert.ok(above.includes('Base [weight: int →Base, seal(): void →Base, label(): void →Base]'), above.join('\n'));
  assert.deepEqual(texts({ lambdas: true, anonymous: true }).filter(text => text.includes('$')), ['pack(): void ↑Base [$1 (Runnable), lambda$pack$0 (Supplier<String>), lambda$pack$1 (Consumer<Integer>)]', 'sort(List<Lamp>): void [lambda$sort$2 (Function<Lamp, String>)]']);
  assert.deepEqual(texts({ kind: true, alphabetically: true }, 'Lamp', true).slice(-3).map(text => text.split(' [')[0]), ['Bulb', 'Kind', 'Switch'], 'File Structure puts the types at the end');
  const at = (line, character) => structureRowAt(structureRows(rows, { ...first, lambdas: true, anonymous: true }), line, character)?.text; assert.deepEqual([at(8, 30), at(25, 45), at(24, 14), at(28, 36), at(7, 0), at(0, 0)], ['WATTS: int = 40', 'run(): void', 'runs: int', 'lambda$pack$0', 'Lamp', undefined]);
  const keys = structureRows(rows, { ...first, inherited: true }).flatMap(function walk(row) { return [row.key, ...(row.rows ?? []).flatMap(walk)]; }); assert.equal(new Set(keys).size, keys.length);
  const method = (name, type, ...parameters) => structureProperty({ kind: 'method', name, text: name, type, parameters })?.name;
  assert.deepEqual([method('getURL', 'String'), method('getX', 'int'), method('isOn', 'int'), method('isOn', 'boolean'), method('get', 'int'), method('getter', 'int'), method('setA', 'void'), method('setA', 'void', 'int'), method('getA', 'int', 'int')], ['URL', 'x', undefined, 'on', undefined, undefined, undefined, 'a', undefined]);
});
async function pure() {
  const text = await workbenchBundle(contents, 'made', { loose: "ICodeEditorService: 'editors'" }); return Function('window', 'document', `${text}\nreturn made;`)({}, {});
}

test('Structure of a Java file stands in place of the outline and goes to its members', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, settled, row } = r; await settled(inText); await r.shot('structure-first');
  assert.equal(await page.locator('.outline-tree').isVisible(), false); assert.deepEqual(await r.picked(), ['Lamp']);
  assert.equal(await row('color: String').locator('.rb-gitw-badge').getAttribute('title'), 'private'); assert.equal(await row('WATTS: int = 40').evaluate(line => line.classList.contains('rb-sw-static')), true);
  // A click only chooses, a double click or Enter goes there.
  await row('color: String').click(); assert.deepEqual(await r.place(), [1, 1]); await row('color: String').dblclick(); assert.deepEqual(await r.place(), [10, 20]); assert.equal(await page.evaluate(() => document.activeElement.className), 'editor');
  await page.evaluate(() => structure.focus()); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.deepEqual(await r.place(), [11, 23]);
  // The keys of the editor work on the chosen member, Escape goes back.
  await page.evaluate(() => structure.focus()); await page.keyboard.press('Alt+F7'); await page.keyboard.press('Shift+F6'); await page.keyboard.press('Alt+F1'); await page.keyboard.press('Escape'); assert.equal(await r.seen('editor'), 1);
  assert.deepEqual((await r.seen('ran')).filter(([id]) => id.startsWith('rocketbrain.desktop')), [['rocketbrain.desktop.structure.key', 'alt+f7'], ['rocketbrain.desktop.structure.key', 'shift+f6'], ['rocketbrain.desktop.structure.selectIn']]);
  // Ctrl++ and Ctrl+-: everything, and the class with its members closed.
  await page.evaluate(() => structure.focus()); await page.keyboard.press('Control+NumpadAdd'); await r.until(async () => (await r.rows()).slice(-8), [' v Bulb', '  glow: int', '  shine(): void', ' v Kind', '  DESK', '  FLOOR', ' v Switch', '  press(): void']);
  await page.keyboard.press('Control+NumpadSubtract'); await settled(inText); await page.evaluate(() => commands['rocketbrain.desktop.structure.expandAll']()); assert.equal((await r.rows()).length, inText.length + 5); await page.evaluate(() => commands['rocketbrain.desktop.structure.collapseAll']()); await settled(inText);
  // Letters search the tree.
  await row('Lamp').click(); await page.keyboard.type('sort'); assert.deepEqual(await r.picked(), ['sort(List<Lamp>): void']); await page.keyboard.press('Escape');
});

test('the sort that was chosen before Java had a tree of its own counts until something is chosen here', { skip: runtime.skip }, async t => {
  const sort = 'rocketbrain.workbench.structureSort', own = 'rocketbrain.workbench.javaStructure.v1', names = list => list.slice(1).map(text => text.trim().replace(/^> /u, '').split(/[ (:]/u)[0]);
  const byName = [...names(inText)].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })), r = await open(t, { saved: { [sort]: 'name' } }); await r.until(async () => names(await r.rows()), byName);
  await r.choose('Alphabetically'); await r.settled(inText); assert.equal(JSON.parse(await r.page.evaluate(key => seen.store.get(key), own)).alphabetically, false, 'what is chosen here is kept');
  const byKind = await open(t, { saved: { [sort]: 'kind' } }); await byKind.until(async () => names(await byKind.rows()).slice(0, 4), ['Bulb', 'Kind', 'Switch', 'Lamp']);
});

test('View Options are kept, the caret chooses its member and a single click goes', { skip: runtime.skip }, async t => {
  const r = await open(t, { follows: true, single: true }), { page, settled, row } = r; await settled(inText);
  for (const key of ['Alphabetically', 'By Kind', 'Fields', 'Inherited', 'Members by Defining Type']) await r.choose(key);
  const shown = ['v Lamp', ' > Bulb', ' > Kind', ' > Switch', ' > Base', ' > Base', ' > Object', ' > Priced', ' > Priced', ' Lamp(String)', ' count(List<Lamp>): int', ' getColor(): String', ' isLit(): boolean', ' setColor(String): void', ' sort(List<Lamp>): void']; await settled(shown); await r.shot('structure-grouped');
  assert.deepEqual(JSON.parse(await page.evaluate(() => seen.store.get('rocketbrain.workbench.javaStructure.v1'))), { alphabetically: true, kind: true, visibility: false, anonymous: false, fields: false, inherited: true, lambdas: false, nonPublic: true, defining: true, properties: false });
  assert.deepEqual(await page.evaluate(() => made.structureViewOptions('java', {}, () => {}).map(row => row === '-' ? '-' : row.caption ? `[${row.caption}]` : `${row.checked ? '✓' : ''}${row.title}`)), ['[Sort]', '✓Alphabetically', '✓By Kind', 'By Visibility', '-', '[Show]', 'Anonymous Classes', 'Fields', '✓Inherited', 'Lambdas', 'Non-public', '-', '[Group]', '✓Members by Defining Type', 'Properties'].map(text => text === 'Non-public' ? '✓Non-public' : text));
  // pack() stands in the closed group of Base: the caret opens it.
  await page.evaluate(() => editors['Lamp.java'].setPosition({ lineNumber: 24, column: 20 })); await r.until(r.picked, ['pack(): void']);
  await row('isLit(): boolean').click(); assert.deepEqual(await r.place(), [20, 20]); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Structure', 'the focus stays in the tree');
  await row('Object').dblclick(); assert.deepEqual((await r.seen('ran')).filter(([id]) => id === 'rocketbrain.java.structure.open'), [], 'a group goes nowhere'); await page.keyboard.press('ArrowRight'); await row('hashCode(): int').dblclick();
  assert.deepEqual((await r.seen('ran')).filter(([id]) => id === 'rocketbrain.java.structure.open').at(-1), ['rocketbrain.java.structure.open', 'java.lang.Object', undefined, { focus: true, name: 'hashCode(): int' }]);
});

test('other files, edits and an engine that is still starting', { skip: runtime.skip }, async t => {
  const r = await open(t, { state: 'starting' }), { page, settled, extension } = r, early = inText.map(text => text.replace(/ ↑.*$/u, '')); await settled(early); extension.java.state = 'running'; await settled(inText, 'the arrows come when the engine is there');
  await page.evaluate(() => commands['rocketbrain.desktop.structure.collapseAll']()); await r.row('Kind').click(); await page.keyboard.press('ArrowRight');
  await page.evaluate(() => front(editors['Priced.java'])); await settled(['v Priced', ' LIMIT: int = 100', ' price(): int', ' twice(): int']);
  // A text file gives the view back to the outline; a Java file has its open rows again.
  await page.evaluate(() => front(editorOf('file:///shop/notes.txt', 'plaintext'))); assert.equal(await page.locator('.outline-tree').isVisible(), true); assert.equal(await page.locator('.rb-sw').count(), 0);
  await page.evaluate(() => front(editors['Lamp.java'])); await settled([...inText.slice(0, 14), ' v Kind', '  DESK', '  FLOOR', ' > Switch']);
  // An edit.
  const [lamp] = extension.documents; lamp.text = lamp.text.replace('int sockets;', 'int sockets;\n    long life;'); lamp.version++; await page.evaluate(() => { for (const run of editors['Lamp.java'].on.content) run(); }); await r.until(async () => (await r.rows()).slice(4, 6), [' sockets: int', ' life: long']);
  // Hidden and shown again, and gone with the window.
  await page.evaluate(() => { seen.isShown = false; structure.update(); }); assert.equal(await page.locator('.rb-sw').count(), 0); await page.evaluate(() => { seen.isShown = true; structure.update(); }); assert.equal(await page.locator('.rb-sw').count(), 1);
  await page.evaluate(() => structure.dispose()); assert.equal(await page.locator('.outline-tree').isVisible(), true); assert.deepEqual(await page.evaluate(() => Object.keys(commands)), []);
});

test('Ctrl+F12: the members in the order of File Structure, its boxes, its gear and the search', { skip: runtime.skip }, async t => {
  const r = await open(t), { page } = r; await r.settled(inText); await page.evaluate(() => { document.querySelector('.editor').focus(); editors['Lamp.java'].setPosition({ lineNumber: 24, column: 20 }); });
  assert.equal(await page.evaluate(uri => commands['rocketbrain.desktop.javaFileStructure'](uri), LAMP), true);
  const popup = page.locator('.rb-file-structure'), list = () => popup.locator('.rb-sw-row').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('.rb-sw-name, .rb-sw-tail')].map(part => part.textContent).join(''))), chosen = () => popup.locator('.rb-sw-row[aria-selected="true"] .rb-sw-name').allTextContents();
  const first = ['Lamp', 'Lamp(String)', 'count(List<Lamp>): int', 'getColor(): String', 'isLit(): boolean', 'pack(): void ↑Base', 'price(): int ↑Priced', 'setColor(String): void', 'sort(List<Lamp>): void', 'color: String', 'lit: boolean', 'sockets: int', 'WATTS: int = 40', 'Bulb', 'Kind', 'Switch'];
  await r.until(list, first); assert.deepEqual(await chosen(), ['pack(): void']); await r.shot('file-structure');
  assert.deepEqual(await popup.locator('label').allTextContents(), ['Inherited members (Ctrl+F12)', 'Anonymous classes (Ctrl+I)', 'Lambdas (Ctrl+L)']);
  await page.keyboard.press('Control+l'); await r.until(async () => (await list()).filter(text => text.includes('$')), ['lambda$pack$0 (Supplier<String>)', 'lambda$pack$1 (Consumer<Integer>)']); assert.deepEqual(await chosen(), ['pack(): void']);
  await page.keyboard.press('Control+l'); await page.keyboard.press('Control+F12'); await r.until(async () => (await list()).filter(text => text.includes('→Base')), ['label(): void →Base', 'seal(): void →Base', 'weight: int →Base']);
  assert.equal(JSON.parse(await page.evaluate(() => seen.store.get('rocketbrain.workbench.javaFileStructure.v1'))).inherited, true); await page.keyboard.press('Control+F12'); await r.until(list, first);
  // The gear: the menu stays open for several choices and the popup with it.
  await popup.getByRole('button', { name: 'View Options' }).click(); const entry = name => page.locator('.rb-tool-window-context-menu:visible [role^="menuitem"]').filter({ hasText: name }); assert.deepEqual(await page.locator('.rb-tool-window-context-menu:visible [role^="menuitem"]').evaluateAll(items => items.map(item => `${item.getAttribute('aria-checked') === 'true' ? '✓' : ''}${item.textContent}`)), ['✓By Kind', 'By Visibility', '✓Alphabetically', '✓Narrow down on typing']);
  await entry('Alphabetically').click(); await entry('By Kind').click(); await r.until(async () => (await list()).slice(1, 4), ['WATTS: int = 40', 'color: String', 'lit: boolean']); assert.equal(await popup.count(), 1);
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 1); await popup.focus(); await page.keyboard.type('glow'); await r.until(list, ['Lamp', 'Bulb', 'glow: int']); await page.keyboard.press('Enter'); assert.equal(await popup.count(), 0); assert.deepEqual(await r.place(), [41, 21]);
  // Without Narrow down the other rows stay.
  await page.evaluate(() => { seen.store.set('x', ''); return commands['rocketbrain.desktop.javaFileStructure']('file:///shop/Lamp.java'); }); await popup.getByRole('button', { name: 'View Options' }).click(); await entry('Narrow down').click(); await page.keyboard.press('Escape'); await popup.focus(); await page.keyboard.type('setC'); await r.until(chosen, ['setColor(String): void']); assert.ok((await list()).length > 10);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.deepEqual(await r.place(), [41, 21]);
});
