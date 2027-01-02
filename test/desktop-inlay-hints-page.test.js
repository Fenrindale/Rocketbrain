'use strict';

// Editor > Inlay Hints (desktop/workbench/rocketbrainInlayHintsPage.ts): the recorded rows, what a check box writes, and the page in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { DEFAULTS, JAVA_EXCLUDED, hintOptions } = require('../src/inlay-hint-settings');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = options => buildSync({ stdin: { contents: "export * from './rocketbrainInlayHintsPage';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, ...options }).outputFiles[0].text;
const module_ = { exports: {} };
new Function('module', 'exports', bundle({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { inlayHintDefaults, inlayHintExcluded, inlayHintOptions, storedInlayHints, inlayHintRows, inlayHintState, inlayHintToggles, toggleInlayHint, inlayHintSettingKeys, inlayHintsKey } = module_.exports;
const runtime = browserRuntime();
// What the installed application starts with.
const settings = { 'editor.codeLens': true, ...applyDesktopExtensionProfile(require('../package.json')).contributes.configurationDefaults, ...Object.fromEntries(['enabled', 'insertValues', 'insertSelect', 'arguments', 'joinInner', 'joinLeft', 'joinRight', 'joinFull'].map(name => [`rocketbrain.sql.inlayHints.${name}`, true])) };
const flat = rows => rows.flatMap(row => [row, ...flat(row.children)]);
const store = (saved = {}) => { const values = { ...settings, ...saved }, staged = {}; return { values, staged, value: key => values[key], stage: (key, value) => { values[key] = value; staged[key] = value; } }; };

test('the page and the extension share their options and defaults', () => {
  assert.deepEqual({ ...inlayHintDefaults }, { ...DEFAULTS });
  assert.deepEqual([...inlayHintExcluded], [...JAVA_EXCLUDED]);
  assert.deepEqual(inlayHintOptions(undefined), hintOptions(undefined));
  // Only what differs is written, and what is written is read again.
  const stored = storedInlayHints({ 'vision.usages': false, unknown: 1 }, { 'vision.usages': true, 'vision.position': 'top', 'params.java.exclude': ['*.one(*)'] });
  assert.deepEqual(stored, { 'vision.position': 'top', 'params.java.exclude': ['*.one(*)'] });
  assert.deepEqual([hintOptions(stored)['vision.position'], hintOptions(stored)['params.java.exclude']], ['top', ['*.one(*)']]);
  assert.deepEqual(storedInlayHints(stored, { 'vision.position': 'right', 'params.java.exclude': [...JAVA_EXCLUDED] }), {});
  const declared = require('../package.json').contributes.configuration, keys = new Set([declared].flat().flatMap(item => Object.keys(item.properties ?? {})));
  assert.ok(keys.has(inlayHintsKey));
  for (const key of [...inlayHintSettingKeys.java, ...inlayHintSettingKeys.database]) if (key.startsWith('rocketbrain.')) assert.ok(keys.has(key), key);
});

test('the rows are the recorded ones, with their state before anything was changed', () => {
  const names = rows => rows.map(row => row.label), java = inlayHintRows(true), database = inlayHintRows(false);
  assert.deepEqual([flat(java).length, flat(database).length], [99, 18]);
  assert.deepEqual(names(java), ['Code vision', 'Parameter names', 'Types', 'Values', 'Annotations', 'Method chains', 'Lambdas', 'URL path', 'Other']);
  assert.deepEqual(names(java[0].children), ['Rename', 'Inheritors', 'Related problems', 'Usages', 'LSP Code Lens', 'Java Configuration', 'Kotlin Script', 'Change signature', 'Code author']);
  assert.deepEqual(names(java[1].children[0].children), ['Parameters reflected in the method name', 'Multiple non-literal arguments with the same type', 'Numbered parameters', 'Enum constant declarations', "'new' expressions", 'Complex expressions as arguments']);
  assert.deepEqual(names(database), ['Code vision', 'Parameter names', 'Other']);
  assert.deepEqual(names(database[1].children[0].children), ['In INSERT values', 'In SELECT expressions', 'For * references', 'For set operations (UNION, INTERSECT, EXCEPT)']);
  const own = store(), live = flat(java).filter(row => row.details.own || row.details.keys || row.details.names);
  for (const row of flat(database).filter(inlayHintToggles)) if (!/LSP|Code vision/.test(row.label)) assert.equal(inlayHintState(row, own) !== 'off', row.on, row.id);
  // Every option is on the page once.
  const keys = live.flatMap(row => row.details.own ?? []);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys.slice().sort(), Object.entries(DEFAULTS).filter(([, value]) => typeof value === 'boolean').map(([key]) => key).sort());
});

test('a group turns everything under it off first, then on; JavaScript and TypeScript write their own settings', () => {
  const rows = flat(inlayHintRows(true)), row = id => rows.find(item => item.id === id), own = store();
  assert.equal(inlayHintState(row('/Types/Java'), own), 'some');
  toggleInlayHint(row('/Types/Java'), own);
  assert.deepEqual(own.staged, { [inlayHintsKey]: { 'types.java.lambda': false, 'types.java.chains': false } });
  assert.equal(inlayHintState(row('/Types/Java'), own), 'off');
  toggleInlayHint(row('/Types/Java'), own);
  assert.deepEqual(own.staged, { [inlayHintsKey]: { 'types.java.var': true } });
  // Literals and the other arguments share one setting: none, literals or all.
  const names = 'typescript.inlayHints.parameterNames.enabled', literal = row('/Parameter names/TypeScript/Literal arguments'), others = row('/Parameter names/TypeScript/Non-literal arguments');
  assert.deepEqual([own.value(names), inlayHintState(literal, own), inlayHintState(others, own)], ['literals', 'on', 'off']);
  toggleInlayHint(others, own); assert.equal(own.value(names), 'all');
  toggleInlayHint(others, own); assert.equal(own.value(names), 'literals');
  toggleInlayHint(others, own); toggleInlayHint(literal, own); assert.equal(own.value(names), 'none');
  toggleInlayHint(literal, own); assert.equal(own.value(names), 'literals');
  // "Include when…" is the opposite of the setting behind it.
  const include = row('/Types/TypeScript/Include when type matches name');
  assert.equal(inlayHintState(include, own), 'on');
  toggleInlayHint(include, own);
  assert.equal(own.value('typescript.inlayHints.variableTypes.suppressWhenTypeMatchesName'), true);
  // A row Rocketbrain has nothing for cannot be changed.
  assert.equal(inlayHintToggles(row('/Types/Groovy')), false);
  const database = flat(inlayHintRows(false)), sql = store(), insert = database.find(item => item.label === 'In INSERT values');
  toggleInlayHint(insert, sql); assert.deepEqual(sql.staged, { 'rocketbrain.sql.inlayHints.insertValues': false });
  toggleInlayHint(insert, sql); assert.deepEqual(sql.staged, { 'rocketbrain.sql.inlayHints.insertValues': true, 'rocketbrain.sql.inlayHints.enabled': true });
  // The row above the joins turns all four, and the two rows that Rocketbrain has nothing for stay as they are.
  const joins = store(); toggleInlayHint(database.find(item => item.label === 'Join cardinality'), joins);
  assert.deepEqual(joins.staged, Object.fromEntries(['Inner', 'Left', 'Right', 'Full'].map(name => [`rocketbrain.sql.inlayHints.join${name}`, false])));
  assert.deepEqual(database.filter(item => /references|operations/u.test(item.label)).map(inlayHintToggles), [false, false]);
});

async function open(t, { java = true, saved = {} } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), failures = [];
  page.on('pageerror', error => failures.push(String(error)));
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{--vscode-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-textLink-foreground:#6b9bfa;--vscode-editor-background:#1e1f22;--vscode-editor-foreground:#bcbec4;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-input-background:#1e1f22;--vscode-dropdown-background:#2b2d30;--vscode-dropdown-foreground:#dfe1e5}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;width:16px;height:16px}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:700px"><div class="rb-settings-dialog" style="display:flex;width:640px;height:660px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div>`);
  await page.addScriptTag({ content: bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([values, java]) => {
    window.staged = {};
    window.hints = made.createInlayHintsPage({ element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } }, { content: document.querySelector('.rb-settings-content'), java,
      layer: () => document.querySelector('.monaco-workbench'), value: key => values[key], stage: (key, value) => { values[key] = value; staged[key] = value; } });
    hints.render();
  }, [{ ...settings, ...saved }, java]);
  const row = (name, level) => page.locator(`.rb-hints-row${level ? `[aria-level="${level}"]` : ''}`).filter({ has: page.locator('.rb-hints-name', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });
  return { page, failures, row, box: (name, level) => row(name, level).first().locator('input'), staged: () => page.evaluate(() => staged), rows: () => page.locator('.rb-hints-name').allTextContents(),
    expand: name => row(name).first().locator('.rb-hints-twisty').click(),
    shot: async name => { if (process.env.RB_IH_SHOTS) await page.screenshot({ path: path.join(process.env.RB_IH_SHOTS, `${name}.png`) }); } };
}

test('the page opens closed and with nothing chosen; a row shows its options and an example', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, side = page.locator('.rb-hints-side');
  assert.deepEqual(await view.rows(), ['Code vision', 'Parameter names', 'Types', 'Values', 'Annotations', 'Method chains', 'Lambdas', 'URL path', 'Other']);
  assert.equal(await side.innerText(), '');
  const [tree, right] = [await page.locator('.rb-hints-tree').boundingBox(), await side.boundingBox()];
  assert.equal(tree.width, 253);
  assert.ok(right.x > tree.x + 253 && right.width >= 300, JSON.stringify([tree, right]));
  assert.deepEqual(await page.locator('.rb-hints-row').evaluateAll(list => [...new Set(list.map(one => one.getBoundingClientRect().height))]), [24]);
  await view.row('Code vision').click();
  assert.deepEqual((await side.locator('.rb-hints-label').allTextContents()), ['Default position for metrics:', 'Visible metrics above declaration:', 'Visible metrics next to declaration:']);
  await side.getByLabel('Default position for metrics:').selectOption('top');
  await side.getByLabel('Visible metrics above declaration:').fill('2');
  assert.deepEqual(await view.staged(), { [inlayHintsKey]: { 'vision.position': 'top', 'vision.above': 2 } });
  await side.getByLabel('Visible metrics above declaration:').fill('500');
  await side.getByLabel('Visible metrics above declaration:').blur();
  assert.equal(await side.getByLabel('Visible metrics above declaration:').inputValue(), '2');
  await view.expand('Code vision');
  assert.deepEqual((await view.rows()).slice(0, 11), ['Code vision', 'Rename', 'Inheritors', 'Related problems', 'Usages', 'LSP Code Lens', 'Java Configuration', 'Kotlin Script', 'Change signature', 'Code author', 'Parameter names']);
  await view.row('Usages').click();
  assert.equal(await side.locator('.rb-hints-sample-off').count(), 0);
  await view.shot('usages');
  await side.getByLabel('Position').selectOption('right');
  await view.box('Usages').click();
  // The example of a hint that is off is struck through.
  assert.ok(await side.locator('.rb-hints-sample-off').count() > 0);
  assert.deepEqual((await view.staged())[inlayHintsKey], { 'vision.position': 'top', 'vision.above': 2, 'vision.usages.position': 'right', 'vision.usages': false });
  assert.equal(await view.box('Code vision').evaluate(box => box.indeterminate), true);
  assert.equal(await view.box('Rename').isDisabled(), true);
  assert.deepEqual(view.failures, []);
});

test('the keys walk through the tree and Space changes the chosen row', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, selected = () => page.locator('.rb-hints-row[aria-selected=true] .rb-hints-name').allTextContents();
  await page.getByRole('tree').focus();
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await selected(), ['Code vision']);
  for (const key of ['ArrowDown', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
  assert.deepEqual(await selected(), ['Java']);
  await page.keyboard.press('Space');
  assert.deepEqual((await view.staged())[inlayHintsKey], { 'params.java': false, 'params.java.enum': false, 'params.java.new': false });
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await selected(), ['Parameter names']);
  await page.keyboard.press('ArrowLeft');
  assert.equal((await view.rows()).length, 9);
  await page.keyboard.press('End');
  assert.deepEqual(await selected(), ['Other']);
  await page.keyboard.press('Home');
  assert.deepEqual(await selected(), ['Code vision']);
  // Taking the changes back leaves the tree as it is; opening the dialog again starts over.
  await page.evaluate(() => { hints.revert(); hints.render(); });
  assert.deepEqual(await selected(), ['Code vision']);
  await page.evaluate(() => { hints.reset(); hints.render(); });
  assert.deepEqual(await selected(), []);
  assert.deepEqual(view.failures, []);
});

test('the exclude list: one pattern in a line, Reset, and lines that are no pattern', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.expand('Parameter names');
  await view.row('Java').click();
  const link = page.getByRole('button', { name: 'Exclude list…' }), dialog = page.getByRole('dialog', { name: 'Parameter Name Hints Exclude List' }), text = page.getByLabel('Patterns'), reset = page.getByRole('button', { name: 'Reset' });
  await link.click();
  assert.equal(await text.inputValue(), JAVA_EXCLUDED.join('\n'));
  assert.equal(await reset.isVisible(), false);
  await view.shot('exclude');
  await text.fill('*.one(*)\n\n  (width, height) \nwrong(');
  assert.equal(await reset.isVisible(), true);
  await page.getByRole('button', { name: 'OK' }).click();
  assert.match(await dialog.getByRole('status').innerText(), /not a pattern: wrong\(/);
  await text.fill('*.one(*)\n\n  (width, height) \ndemo.Parcel.*');
  await page.getByRole('button', { name: 'OK' }).click();
  assert.equal(await dialog.count(), 0);
  assert.deepEqual((await view.staged())[inlayHintsKey], { 'params.java.exclude': ['*.one(*)', '(width, height)', 'demo.Parcel.*'] });
  await link.click();
  assert.equal(await text.inputValue(), '*.one(*)\n(width, height)\ndemo.Parcel.*');
  await reset.click();
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.deepEqual((await view.staged())[inlayHintsKey], { 'params.java.exclude': ['*.one(*)', '(width, height)', 'demo.Parcel.*'] }, 'Escape keeps what was there');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Exclude list…');
  await link.click(); await reset.click(); await page.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual((await view.staged())[inlayHintsKey], {});
  // JavaScript has a list in the original; Rocketbrain has no such setting there.
  await view.row('JavaScript').click();
  assert.equal(await link.isDisabled(), true);
  assert.deepEqual(view.failures, []);
});

test('DataGrip shows its three groups, and INSERT values write the SQL settings', { skip: runtime.skip }, async t => {
  const view = await open(t, { java: false }), { page } = view;
  assert.deepEqual(await view.rows(), ['Code vision', 'Parameter names', 'Other']);
  await view.row('Code vision').click();
  assert.equal(await page.getByLabel('Default position for metrics:').inputValue(), 'top');
  assert.equal(await page.getByLabel('Default position for metrics:').isDisabled(), true);
  await view.expand('Parameter names'); await view.expand('SQL');
  await view.box('In INSERT values').click();
  assert.deepEqual(await view.staged(), { 'rocketbrain.sql.inlayHints.insertValues': false });
  assert.equal(await view.box('For * references').isDisabled(), true);
  await view.shot('database');
  assert.deepEqual(view.failures, []);
});
