'use strict';

// Settings › Editor › Intentions (desktop/workbench/rocketbrainIntentionsPage.ts): the page in a browser, and what it does to the
// actions of Alt+Enter. Recordings: docs/desktop-02970-inspections.md.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { build } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), entry = path.join(workbenchDir, 'rocketbrainIntentionsPage.ts');
const everything = { contents: "export * from './rocketbrainIntentionsPage'; export * from './rocketbrainIntentionFilter';", resolveDir: workbenchDir, loader: 'ts' };
const KEY = 'rocketbrain.editor.disabledIntentions';
// The services of Code OSS are not here; the page and the filter are used without them.
const services = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/\.\.\// }, ({ path: name }) => ({ path: name, namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= new Map()).set(id, run); } }; export const IConfigurationService = "configuration"; export const ILanguageFeaturesService = "features"; export const ILanguageService = "languages"; export const tokenizeToString = async () => ""; export const LightBulbWidget = globalThis.rbBulb ?? class { update() {} };' }));
} };
const bundle = async options => (await build({ bundle: true, write: false, plugins: [services], ...options })).outputFiles[0].text;
async function load() {
  const module_ = { exports: {} };
  new Function('module', 'exports', await bundle({ stdin: everything, format: 'cjs' }))(module_, module_.exports);
  return module_.exports;
}

test('the rows are the recorded ones; what Rocketbrain does has an action, a text and code of its own', async () => {
  const { intentionTree, intentionRules, disabledIntentions } = await load();
  const leaves = nodes => nodes.flatMap(node => node.leaf ? [node.id] : leaves(node.children));
  const [java, database] = [leaves(intentionTree(true)), leaves(intentionTree(false))];
  assert.deepEqual([java.length, database.length], [619, 88]);
  assert.equal(new Set(java).size, java.length);
  assert.deepEqual(intentionTree(true).map(node => node.label).slice(0, 6), ['Air', 'CSS', 'Docker', 'EditorConfig', 'Flow JS', 'Groovy']);
  for (const [id, rule] of Object.entries(intentionRules)) {
    assert.ok(java.includes(id) || database.includes(id), id);
    assert.ok(rule.help && rule.before !== rule.after, id);
    assert.match(rule.before, /^[^›]*‹[^‹]+›[^‹]*$/u, id);
    assert.doesNotMatch(rule.after, /[‹›]/u, id);
  }
  assert.deepEqual([...disabledIntentions(['Java > Declaration > Create test', 'Nothing', 3])], ['Java > Declaration > Create test']);
  assert.deepEqual([...disabledIntentions('x')], []);
  assert.deepEqual(leaves(intentionTree(true, ['split', 'declaration'])).filter(id => id.startsWith('Java >')), ['Java > Declaration > Split declaration', 'Java > Declaration > Split declaration and initialization']);
});

test('the samples of the SQL rows are what the actions write', async () => {
  const { intentionRules } = await load(), { applyIntention, sqlIntentions } = require('../src/db/sql-intentions');
  const table = (name, ...columns) => ({ name, columns: columns.map(column => ({ name: column })) });
  const catalog = { database: 'map', views: [], tables: [table('towns', 'id', 'name', 'region'), table('trips', 'id', 'town', 'km'), table('fares', 'town', 'price')] };
  const wrong = [];
  const line = text => text.replace(/\s+/gu, ' ').replace(/\( | (?=[),;])/gu, found => found.trim()).toLowerCase();
  for (const [id, rule] of Object.entries(intentionRules).filter(([id]) => id.startsWith('SQL > '))) {
    const text = rule.before.replace(/[‹›]/gu, ''), caret = rule.before.indexOf('‹');
    const offered = sqlIntentions(text, caret, { dialect: 'mysql', catalog }).find(item => rule.title.test(item.title));
    if (!offered) { wrong.push(id); continue; }
    if (line(offered.run ? `${offered.run};` : applyIntention(text, offered)) !== line(rule.after)) wrong.push([id, applyIntention(text, offered), offered.run]);
  }
  assert.deepEqual(wrong, []);
});

test('an intention that is off takes its action away in its languages, whoever offers it', async () => {
  const { intentionFilter, filterIntentions } = await load();
  const allow = intentionFilter(['Java > Expressions > Flip commutative method call', 'JavaScript > ECMAScript 6 > Convert to async function', 'Java > Refactorings > Extract method']);
  assert.deepEqual([['java', 'Invert equals'], ['java', 'Invert local variable'], ['typescript', 'Invert equals'], ['javascript', 'Convert to async function'], ['java', 'Extract to method'],
    ['java', 'Extract Java Method…'], ['java', 'Extract to constant']].map(([language, title]) => allow(language, title)), [false, true, true, false, false, false, true]);
  let disposed = 0, calls = [];
  const provider = { extra: 7, async provideCodeActions(...args) { calls.push(args); return { actions: [{ title: 'Invert equals' }, { title: 'Add import' }], dispose() { disposed++; } }; }, resolveCodeAction() { return this.extra; } };
  const none = { provideCodeActions: () => undefined };
  class Registry { providers = [provider, none]; all(model) { assert.ok(this.providers); return model ? this.providers : []; } }
  const registry = new Registry(), model = { getLanguageId: () => 'java' };
  let now = () => true;
  const undo = filterIntentions(registry, () => now);
  const [own, empty] = registry.all(model);
  assert.equal(registry.all(model)[0], own, 'the same one each time, or Code OSS asks again without end');
  assert.equal((await own.provideCodeActions(model, 'range', 'context', 'token')).actions.length, 2);
  assert.deepEqual(calls[0], [model, 'range', 'context', 'token']);
  now = allow;
  const list = await own.provideCodeActions(model, 'range');
  assert.deepEqual(list.actions.map(action => action.title), ['Add import']);
  list.dispose(); assert.equal(disposed, 1);
  assert.equal(own.resolveCodeAction(), 7);
  assert.equal(await empty.provideCodeActions(model), undefined);
  assert.deepEqual(registry.all(undefined), []);
  undo.dispose(); assert.equal(registry.all(model)[0], provider);
});

test('the bulb goes out where the list of Alt+Enter would open nothing', async () => {
  // The three members of the bulb of Code OSS that count here.
  const bulb = class { calls = []; constructor(editor) { this._editor = editor; } update(actions, trigger, at) { this.calls.push(['show', actions.validActions.length, trigger, at]); } hide() { this.calls.push('hide'); } getPosition() { return null; } gutterHide() { this.calls.push('gutter'); } };
  globalThis.rbBulb = bulb; const own = bulb.prototype.update; try { await load(); } finally { delete globalThis.rbBulb; }
  globalThis.rbCommands.get('rocketbrain.desktop.intentions.start')({ get: () => ({ getValue: () => undefined, onDidChangeConfiguration() {}, codeActionProvider: { all: () => [] } }) }); delete globalThis.rbCommands; assert.notEqual(bulb.prototype.update, own);
  const text = 'class A {\n    private int size;\n    Object b = new Object() { int c; };\n}\n', getOffsetAt = ({ lineNumber, column }) => text.split('\n').slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0) + column - 1;
  /** What the bulb does with these actions, with the caret at a place or a word selected. */
  const shown = (actions, { language = 'java', at = { lineNumber: 2, column: 22 }, isSelected = false, model = { getLanguageId: () => language, getValue: () => text, getOffsetAt } } = {}) => { const widget = new bulb({ getModel: () => model, getSelection: () => ({ isEmpty: () => !isSelected, getPosition: () => at }) }); widget.update({ validActions: actions.map(action => ({ action: typeof action === 'string' ? { title: action } : action })) }, 'auto', at); return widget.calls; };
  const field = ['Add Javadoc comment', "Generate Getter and Setter for 'size'", "Generate Getter for 'size'", "Change modifier for 'size'", "Add final modifier for 'size'"], fix = { title: "Remove field 'size'", kind: 'quickfix', diagnostics: [{ severity: 4, startLineNumber: 2, startColumn: 17, endLineNumber: 2, endColumn: 21 }] }, dark = ['gutter', 'hide'];
  assert.deepEqual(shown(field), dark, 'behind the semicolon of a private field'); assert.deepEqual(shown([...field, 'Add access modifier']), [['show', 6, 'auto', { lineNumber: 2, column: 22 }]], 'the whole set, as a press on the bulb shows it');
  // The fix of an unused field counts at its name alone, and an error everywhere on the line.
  assert.deepEqual(shown([...field, fix]), dark); assert.equal(shown([...field, fix], { at: { lineNumber: 2, column: 18 } })[0][0], 'show'); assert.equal(shown([{ ...fix, diagnostics: [{ ...fix.diagnostics[0], severity: 8 }] }])[0][0], 'show');
  // Two of the engine's have a place in the list by what is selected and where the caret is.
  assert.deepEqual(shown(['Extract to local variable']), dark); assert.equal(shown(['Extract to local variable'], { isSelected: true })[0][0], 'show');
  assert.deepEqual(['new Object', 'int c'].map(word => { const before = text.slice(0, text.indexOf(word) + 1).split('\n'); return shown(['Convert anonymous to nested class'], { at: { lineNumber: before.length, column: before.at(-1).length } })[0] === 'gutter'; }), [false, true], 'before the body and in it');
  // The names of the Java engine say nothing about other languages, and without a text Code OSS decides.
  assert.equal(shown(field, { language: 'sql' })[0][0], 'show'); assert.deepEqual(shown([]), dark); assert.equal(shown(field, { model: null })[0][0], 'show');
});

test('the filter follows the setting and starts once', async () => {
  await load();
  const listeners = [], settings = new Map([[KEY, ['Java > Expressions > Flip commutative method call']]]);
  const provider = { provideCodeActions: () => ({ actions: [{ title: 'Invert equals' }], dispose() { } }) }, codeActionProvider = { all: () => [provider] };
  const services_ = { configuration: { getValue: key => settings.get(key), onDidChangeConfiguration: listener => listeners.push(listener) }, features: { codeActionProvider } };
  const start = () => globalThis.rbCommands.get('rocketbrain.desktop.intentions.start')({ get: id => services_[id] });
  start(); const all = codeActionProvider.all; start();
  assert.equal(codeActionProvider.all, all);
  const titles = async () => (await codeActionProvider.all({})[0].provideCodeActions({ getLanguageId: () => 'java' })).actions.length;
  assert.equal(await titles(), 0);
  settings.set(KEY, []); listeners[0]({ affectsConfiguration: () => false });
  assert.equal(await titles(), 0);
  listeners[0]({ affectsConfiguration: key => key === KEY });
  assert.equal(await titles(), 1);
  delete globalThis.rbCommands;
});

const runtime = browserRuntime();
async function open(t, { java = true, value = [], first } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 605, height: 640 } }), failures = [];
  page.on('pageerror', error => failures.push(String(error)));
  await page.setContent(`<style>body{margin:0;background:#2b2d30;color:#dfe1e5;color-scheme:dark;font:13px "Segoe UI";--vscode-panel-border:#393b40;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-editor-background:#1e1f22;--vscode-editor-foreground:#bcbec4;--vscode-editorLineNumber-foreground:#4b5059;--vscode-input-background:#1e1f22;--vscode-editor-findMatchHighlightBackground:#ba9752}.codicon{display:inline-block;width:16px;height:16px}${process.env.RB_PAGE_CSS ? fs.readFileSync(process.env.RB_PAGE_CSS, 'utf8') : ''}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench" style="height:640px"><div class="rb-settings-dialog" style="display:flex;width:605px;height:600px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div>`);
  await page.addScriptTag({ content: await bundle({ entryPoints: [entry], format: 'iife', globalName: 'made' }) });
  await page.evaluate(({ java, value, first, KEY }) => {
    window.store = { [KEY]: value }; const content = document.querySelector('.rb-settings-content');
    const own = made.createIntentionsPage({ element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } }, { content, java, first, value: key => store[key], stage: (key, next) => { store[key] = next; } });
    window.draw = () => { content.replaceChildren(); own.render(); }; window.intentions = own; draw();
  }, { java, value, first, KEY });
  const exact = text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  const row = name => page.locator('[role=treeitem]').filter({ has: page.locator('.rb-hints-name', { hasText: exact(name) }) }).first();
  return { page, failures, row, box: name => row(name).locator('input'), side: page.locator('.rb-intent-side'), stored: () => page.evaluate(key => store[key], KEY),
    rows: () => page.locator('.rb-hints-name').allTextContents(), shot: name => process.env.RB_PAGE_SHOTS && page.screenshot({ path: path.join(process.env.RB_PAGE_SHOTS, `${name}.png`) }) };
}

test('the page can open at one intention, which is in sight', { skip: runtime.skip }, async t => {
  const { page } = await open(t, { first: 'Java > Refactorings > Introduce local variable' }), row = page.locator('[role=treeitem][aria-selected=true]'), tree = await page.locator('.rb-intent-tree').boundingBox(), box = await row.boundingBox();
  assert.equal(await row.innerText(), 'Introduce local variable'); assert.ok(box.y >= tree.y && box.y + box.height <= tree.y + tree.height, JSON.stringify([box, tree])); assert.match(await page.locator('.rb-intent-side').innerText(), /^Keeps the value of an expression/);
  const top = await page.locator('.rb-intent-tree').evaluate(element => { element.scrollTop = 0; element.dispatchEvent(new Event('scroll')); return element.scrollTop; }); await page.evaluate(() => draw()); assert.equal(await page.locator('.rb-intent-tree').evaluate(element => element.scrollTop), top, 'only the first time');
});

test('the page opens with all groups open, the first one chosen and the search ready', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, side } = view;
  assert.deepEqual((await view.rows()).slice(0, 3), ['Air', 'Add to agent context', 'CSS']);
  assert.equal(await page.locator('[role=treeitem][aria-selected=true]').innerText(), 'Air');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Search intentions');
  // Typing into the search of the Settings window draws the page again and stays there.
  await page.evaluate(() => { const search = document.createElement('input'); search.id = 'settings'; document.querySelector('.rb-settings-dialog').prepend(search); search.focus(); draw(); });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'settings');
  await page.evaluate(() => { document.querySelector('#settings').remove(); draw(); });
  assert.match(await side.innerText(), /^Air is a group of intentions\./);
  assert.equal(await side.locator('.rb-intent-frame').innerText(), 'frame');
  const [tree, about] = [await page.locator('.rb-intent-tree').boundingBox(), await side.boundingBox()];
  assert.ok(Math.abs(tree.width - about.width) < 12 && about.x - tree.x - tree.width < 10, JSON.stringify([tree, about]));
  assert.equal((await view.row('CSS').boundingBox()).height, 24);
  await view.shot('intent-a');
  await page.getByTitle('Collapse All').click();
  assert.deepEqual((await view.rows()).slice(0, 4), ['Air', 'CSS', 'Docker', 'EditorConfig']);
  await view.row('CSS').locator('.rb-hints-twisty').click();
  assert.equal((await view.rows())[2], 'Apply width and height of background image');
  await page.getByTitle('Expand All').click();
  assert.equal((await view.rows()).length, 619 + 65);
  assert.deepEqual(view.failures, []);
});

test('what has an action can be turned off alone or with its group; the rest keeps its mark', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, side } = view;
  await page.getByLabel('Search intentions').fill('simplify boolean');
  assert.equal(await view.box('Simplify boolean expression').isDisabled(), true);
  assert.equal(await view.box('Simplify boolean expression').isChecked(), true);
  await page.getByLabel('Search intentions').fill('split declaration');
  await view.row('Split declaration').click();
  assert.equal(await side.locator('.rb-intent-code').first().innerText(), '1\nint count = items.size();');
  assert.deepEqual(await page.locator('[role=treeitem][aria-selected=true] mark').allTextContents(), ['Split', 'declaration']);
  await view.box('Split declaration').click();
  assert.deepEqual(await view.stored(), ['Java > Declaration > Split declaration']);
  assert.equal(await view.box('Java').evaluate(box => box.indeterminate), true);
  await view.shot('intent-b');
  await page.getByTitle('Clear search').click();
  assert.equal((await view.rows())[0], 'Air');
  // Only what Rocketbrain does is turned off with the group.
  await view.box('Java').click();
  assert.equal((await view.stored()).length, 0, 'a group that is partly on goes on first');
  await view.box('Java').click();
  const stored = await view.stored();
  assert.ok(stored.length > 12 && stored.every(id => id.startsWith('Java > ')), stored.join());
  assert.equal(await view.box('Groovy').isDisabled(), true);
  await page.evaluate(key => { store[key] = []; draw(); }, KEY);
  assert.equal(await view.box('Java').isChecked(), true, 'taken back');
  assert.deepEqual(view.failures, []);
});

test('the keys walk through the tree', { skip: runtime.skip }, async t => {
  const view = await open(t, { java: false }), { page } = view, chosen = () => page.locator('[role=treeitem][aria-selected=true]').innerText();
  assert.deepEqual((await view.rows()).slice(0, 3), ['Air', 'Add to agent context', 'Database']);
  for (const [key, name] of [['ArrowDown', 'Add to agent context'], ['ArrowDown', 'Database'], ['ArrowLeft', 'Database'], ['ArrowDown', 'JSON'], ['ArrowUp', 'Database'], ['ArrowRight', 'Database'], ['ArrowRight', 'Run query in console'], ['ArrowLeft', 'Database'], ['End', 'Missing optional properties'], ['Home', 'Air']]) {
    await page.keyboard.press(key);
    assert.equal(await chosen(), name, key);
  }
  await page.keyboard.press('PageDown');
  assert.notEqual(await chosen(), 'Air');
  await page.keyboard.press('Space');
  assert.deepEqual(await view.stored(), [], 'no SQL action can be turned off yet');
  assert.deepEqual(view.failures, []);
});
