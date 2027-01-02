'use strict';

// Tools > Actions on Save in a browser: the lists of file types and of profiles, Build project, and what Code OSS makes of a language that an
// action leaves out (desktop/workbench/rocketbrainActionsOnSavePage.ts, docs/desktop-05980-typing-and-saving.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const runtime = browserRuntime(), workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), TYPES = 'rocketbrain.actionsOnSave.fileTypes', PROFILE = 'rocketbrain.java.cleanupOnSaveProfile';
const PROFILES = { current: 'project:Project Default', list: [{ key: 'project:Project Default', name: 'Project Default', project: true }, { key: 'ide:Default', name: 'Default', project: false }, { key: 'ide:Mine', name: 'Mine', project: false }] };

async function open(t, { values = {}, java = true, build = true } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 620 } }), failures = []; page.on('pageerror', error => failures.push(String(error)));
  const styles = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8'), colors = '--vscode-foreground:#dfe1e5;--vscode-menu-background:#2b2d30;--vscode-menu-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-activeSelectionForeground:#dfe1e5;--vscode-textLink-foreground:#6b9bfa;--vscode-focusBorder:#3574f0';
  await page.setContent(`<!DOCTYPE html><style>:root{${colors}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${styles}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:620px"><div class="rb-settings-backdrop" style="display:block"><div class="rb-settings-dialog" style="display:block;width:800px"><div class="rb-settings-content" style="width:760px"></div></div></div></div>`);
  await page.addScriptTag({ content: await workbenchBundle("export * from './rocketbrainActionsOnSavePage'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", 'made') });
  await page.evaluate(({ values, java, build, profiles }) => {
    window.usual = { 'editor.formatOnSave': false, 'editor.codeActionsOnSave': {}, ...values }; window.opened = []; window.loads = 0; let auto = undefined; const root = document.querySelector('.monaco-workbench'), content = document.querySelector('.rb-settings-content');
    window.view = made.createActionsOnSavePage({ element: (tag, name) => { const one = document.createElement(tag); one.className = name; return one; } }, { content, java, value: key => usual[key], stage: (key, value) => { usual[key] = value; }, layer: () => root, menu: (point, label, entries) => made.showRecordedMenu(root, point, label, entries),
      openPage: path => opened.push(path), profiles: async () => profiles, build: { value: () => auto, set: on => { auto = on; usual.auto = on; }, load: async () => { loads++; auto = build; } }, configureScope() {}, configureAutosave() {} }); view.render();
  }, { values, java, build, profiles: PROFILES });
  const row = name => page.locator('.rb-aos-row').filter({ has: page.locator('.rb-aos-name', { hasText: name }) }), links = name => row(name).locator('.rb-aos-list');
  return { page, failures, row, links, usual: key => page.evaluate(key => usual[key], key), types: () => page.locator('.rb-aos-type').evaluateAll(all => all.map(one => `${one.getAttribute('aria-checked') === 'true' ? 'x' : one.getAttribute('aria-checked') === 'mixed' ? '-' : ' '} ${one.textContent}${one.getAttribute('aria-selected') === 'true' ? ' <' : ''}`)),
    shot: async name => { if (process.env.RB_PD_SHOTS) { fs.mkdirSync(process.env.RB_PD_SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `save-${name}.png`) }); } } };
}

test('the file types of an action: marks count at once, all of them are the same as no list, and keys work', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, links, types } = view, link = links('Optimize imports'), list = page.getByRole('tree', { name: 'File types' }); assert.equal(await link.textContent(), 'All file types');
  await link.click(); assert.deepEqual(await types(), ['x All file types <', 'x Java', 'x JavaScript', 'x TypeScript']); assert.equal(await list.evaluate(one => document.activeElement === one), true); await view.shot('types');
  const below = await list.boundingBox(), at = await link.boundingBox(); assert.ok(below.y >= at.y + at.height && Math.abs(below.x - at.x) < 2, 'it stands below the link');
  await page.locator('.rb-aos-type', { hasText: 'JavaScript' }).click(); assert.deepEqual(await types(), ['- All file types', 'x Java', '  JavaScript <', 'x TypeScript']); assert.equal(await link.textContent(), 'Files: Java, 1 more'); assert.deepEqual(await view.usual(TYPES), { imports: ['java', 'typescript'] });
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space'); assert.equal(await link.textContent(), 'Files: Java'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Space'); assert.equal(await link.textContent(), 'Select file types'); assert.deepEqual(await view.usual(TYPES), { imports: [] });
  await page.keyboard.press('Home'); await page.keyboard.press('Space'); assert.deepEqual(await types(), ['x All file types <', 'x Java', 'x JavaScript', 'x TypeScript']); assert.deepEqual(await view.usual(TYPES), {}); assert.equal(await link.textContent(), 'All file types'); assert.equal(await link.locator('.codicon-chevron-down').count(), 1);
  await page.keyboard.press('Escape'); assert.equal(await list.count(), 0); assert.equal(await link.evaluate(one => document.activeElement === one), true);
  // The other action has a list of its own, and a click beside it ends it.
  await links('Reformat code').click(); assert.equal((await types()).length, 12); await page.locator('.rb-aos-type', { hasText: 'SQL' }).click(); assert.equal(await links('Reformat code').textContent(), 'Files: CSS, 9 more'); assert.equal(await link.textContent(), 'All file types'); await page.mouse.click(850, 600); assert.equal(await list.count(), 0); await link.click(); assert.equal(await list.count(), 1); await link.click(); assert.equal(await list.count(), 0, 'its own link ends it'); await link.click(); await links('Reformat code').click(); assert.equal((await types()).length, 12); assert.equal(await list.count(), 1); assert.deepEqual(view.failures, []);
});

test('Database mode shows its own types and keeps the others as they are', { skip: runtime.skip }, async t => {
  const view = await open(t, { java: false, values: { [TYPES]: { reformat: ['java', 'sql', 'json'] } } }), link = view.links('Reformat code'); assert.equal(await link.textContent(), 'Files: JSON, 1 more'); await link.click(); assert.ok(!(await view.types()).some(name => /Java$|Kotlin|Scala/u.test(name)));
  await view.page.locator('.rb-aos-type', { hasText: 'JSON' }).click(); assert.deepEqual(await view.usual(TYPES), { reformat: ['java', 'sql'] }); assert.equal(await link.textContent(), 'Files: SQL'); assert.deepEqual(view.failures, []);
});

test('the cleanup takes a profile, and Build project shows what the project says', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, row, links } = view, link = links('Run code cleanup'), menu = name => page.getByRole('menuitemradio', { name, exact: true }).or(page.getByRole('menuitemcheckbox', { name, exact: true })).or(page.getByRole('menuitem', { name, exact: true }));
  await page.waitForFunction(() => document.querySelector('[aria-label="Build project"]').checked); assert.equal(await page.evaluate(() => loads), 1); await row('Build project').locator('input').uncheck(); assert.equal(await view.usual('auto'), false);
  await row('Run code cleanup').locator('input').check(); assert.deepEqual(await view.usual('editor.codeActionsOnSave'), { 'source.codeCleanup': 'always' }); assert.equal(await link.textContent(), 'Project Profile');
  await link.click(); await menu('Mine').waitFor(); await view.shot('profiles'); await menu('Mine').click(); assert.equal(await view.usual(PROFILE), 'ide:Mine'); assert.equal(await link.textContent(), 'Mine'); await link.click(); await menu('Project Profile').click(); assert.equal(await view.usual(PROFILE), ''); assert.equal(await link.textContent(), 'Project Profile');
  await row('Run code cleanup').hover(); await page.getByRole('button', { name: 'Configure inspections…' }).click(); await row('Build project').hover(); await page.getByRole('button', { name: 'Compiler settings…' }).click(); assert.deepEqual(await page.evaluate(() => opened), ['Editor > Inspections', 'Build, Execution, Deployment > Compiler']);
  // A profile that the setting names is shown by its name, also before the list was asked for.
  const other = await open(t, { values: { [PROFILE]: 'project:Project Default' } }); await other.page.waitForFunction(() => /^Project Default/u.test([...document.querySelectorAll('.rb-aos-list')].at(-1).textContent)); assert.deepEqual([...view.failures, ...other.failures], []);
});

test('Build project of Actions on Save and Build project automatically of the page Compiler are one value', async () => {
  const COMMAND = 'rocketbrain.java.compiler.build', asked = [], flush = async () => { for (let index = 0; index < 8; index++) await new Promise(resolve => setImmediate(resolve)); }, { readBuild, freshProfile } = require('../src/java/build-settings'), state = JSON.parse(JSON.stringify(readBuild()));
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService: { keys: () => ({ default: ['editor.formatOnSave', 'editor.codeActionsOnSave'] }), getValue: () => undefined, inspect: () => ({ defaultValue: undefined }), async updateValue() {} }, externalCommands: { [COMMAND]: async request => { asked.push(JSON.parse(JSON.stringify(request))); return { token: `t${asked.length}`, root: 'C:\\shop', state: { ...state, ...JSON.parse(JSON.stringify(request.state ?? {})) }, fresh: freshProfile(''), modules: [] }; }, 'rocketbrain.java.compiler.settings': async () => undefined } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'actions-on-save-java' }); await flush();
  const within = element => element.children.flatMap(child => [child, ...within(child)]), dialog = () => within(workbench.root.querySelector('.rb-settings-backdrop')), box = () => dialog().find(element => element.tag === 'input' && element.attributes.get('aria-label') === 'Build project'), button = text => dialog().find(element => element.tag === 'button' && element.textContent === text);
  assert.deepEqual(asked, [{ action: 'read' }]); assert.equal(box().checked, true); assert.notEqual(box().disabled, true); assert.equal(button('Apply').disabled, true);
  box().checked = false; box().listeners.get('change')(); assert.equal(button('Apply').disabled, false); button('Apply').click(); await flush(); assert.deepEqual([asked[1].action, asked[1].state.auto], ['apply', false]); assert.equal(button('Apply').disabled, true);
});

test('a language that an action leaves out is laid out by nobody, whatever the setting for all languages says', { skip: missingCheckout }, async () => {
  const contents = `export { Registry } from './platform/registry/common/platform.js'; export { Extensions } from './platform/configuration/common/configurationRegistry.js'; export { ConfigurationModel } from './platform/configuration/common/configurationModels.js'; export { DefaultConfiguration } from './platform/configuration/common/configurations.js';`;
  const own = new Function(`${await workbenchBundle("export * from './rocketbrainActionsOnSavePage';", 'made')}; return made;`)(), code = new Function(`${await codeOssBundle(contents, { own: /^platform\/(?:configuration|registry|jsonschemas|instantiation)\/common\//u })}; return code;`)();
  assert.deepEqual(own.saveTypeDefaults({}, ['java', 'sql']), []); assert.deepEqual(own.saveTypeDefaults(undefined, ['java']), []); const [next] = own.saveTypeDefaults({ reformat: ['java'], imports: ['java'] }, ['java', 'sql', 'plaintext']); assert.deepEqual(Object.keys(next.overrides), ['[sql]', '[plaintext]']);
  const registry = code.Registry.as(code.Extensions.Configuration); registry.registerConfiguration({ id: 'editor', properties: { 'editor.formatOnSave': { type: 'boolean', default: false, scope: 6 }, 'editor.codeActionsOnSave': { type: 'object', default: {}, scope: 6 } } });
  const model = async () => { const usual = new code.DefaultConfiguration({ trace() {}, error() {} }); await usual.initialize(); const user = code.ConfigurationModel.createEmptyModel({ trace() {} }); user.setValue('editor.formatOnSave', true); user.setValue('editor.codeActionsOnSave', { 'source.organizeImports': 'always', 'source.codeCleanup': 'always' }); return usual.configurationModel.merge(user); }, of = (from, language) => ['editor.formatOnSave', 'editor.codeActionsOnSave'].map(key => from.override(language).getValue(key));
  registry.deltaConfiguration({ removedDefaults: [], addedDefaults: [next] }); let now = await model(); assert.deepEqual(of(now, 'java'), [true, { 'source.organizeImports': 'always', 'source.codeCleanup': 'always' }]); assert.deepEqual(of(now, 'sql'), [false, { 'source.organizeImports': 'never', 'source.codeCleanup': 'always' }]);
  registry.deltaConfiguration({ removedDefaults: [next], addedDefaults: [] }); now = await model(); assert.deepEqual(of(now, 'sql'), [true, { 'source.organizeImports': 'always', 'source.codeCleanup': 'always' }]);
  assert.deepEqual(own.saveTypeDefaults({ imports: [] }, ['java'], ['source.organizeImports', 'source.fixAll']), [{ overrides: { '[java]': { 'editor.codeActionsOnSave': ['source.fixAll'] } } }], 'the older form of the setting');
});
