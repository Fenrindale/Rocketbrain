'use strict';

// Settings | Build, Execution, Deployment | Compiler | Java Compiler (desktop/workbench/rocketbrainJavaCompilerPage.ts) in a browser, over a real .idea/compiler.xml (src/java/compiler-settings-vscode.js).
// What the original shows: docs/desktop-05610-java-compiler.md.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { LEVELS } = require('../src/java/compiler-settings');
const { SETTINGS, createCompilerOptions } = require('../src/java/compiler-settings-vscode');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n';
async function open(t, { file, modules = ['core', 'shop', 'web'], isTrusted = true } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-compiler-page-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); const own = path.join(root, '.idea', 'compiler.xml');
  if (file) { fs.mkdirSync(path.dirname(own)); fs.writeFileSync(own, file); }
  const projects = modules.map(name => ({ id: name, name, root: path.join(root, name), uri: pathToFileURL(path.join(root, name)).href, tool: 'java', compliance: '25' })), commands = new Map();
  createCompilerOptions({ workspace: { isTrusted, workspaceFolders: [{ uri: { scheme: 'file', authority: '', fsPath: root } }], textDocuments: [] }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } } }, { projects: () => projects, roots: () => [root], request: async () => ({}) });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 1000 } }), failures = []; page.on('pageerror', error => failures.push(String(error)));
  const styles = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8'), colors = '--vscode-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-input-background:#1e1f22;--vscode-input-foreground:#dfe1e5;--vscode-dropdown-background:#1e1f22;--vscode-dropdown-foreground:#dfe1e5;--vscode-focusBorder:#3574f0;--vscode-descriptionForeground:#868a91;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-editor-background:#1e1f22';
  await page.setContent(`<style>:root{${colors}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${styles}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:980px"><div class="rb-clone-backdrop rb-settings-backdrop" style="display:block;padding:0"><div class="rb-settings-dialog" style="display:flex;width:700px;height:960px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.exposeFunction('runCommand', async (id, request) => { try { return { value: await commands.get(id)(request) }; } catch (error) { return { error: error.message }; } });
  await page.addScriptTag({ content: await workbenchBundle("export * from './rocketbrainJavaCompilerPage';", 'made') });
  await page.evaluate(() => {
    window.told = []; window.accepted = 0; const host = { root: document.querySelector('.monaco-workbench') };
    window.compiler = made.createJavaCompilerPage(host, { content: document.querySelector('.rb-settings-content'), width: 611, active: () => true, update: text => told.push(text ?? ''), accept: () => accepted++, run: async (id, request) => { const answer = await runCommand(id, JSON.parse(JSON.stringify(request))); if (answer.error) throw Error(answer.error); return answer.value; } });
    compiler.render();
  });
  const table = name => page.getByRole('table', { name, exact: true }), frame = name => page.locator('.rb-dbmisc-frame').filter({ has: table(name) });
  return { page, root, own, failures, levels: table('Per-module bytecode version'), overrides: table('Override compiler parameters per-module'), tool: (name, tool) => frame(name).getByRole('button', { name: tool, exact: true }), modules: page.getByRole('dialog', { name: 'Choose Module' }),
    field: name => page.getByLabel(name, { exact: true }), changed: () => page.evaluate(() => compiler.changed()), told: () => page.evaluate(() => told.filter(Boolean)), apply: () => page.evaluate(() => compiler.apply().then(() => '', error => error.message)), text: () => fs.readFileSync(own, 'utf8'),
    shot: async name => { if (process.env.RB_PD_SHOTS) { fs.mkdirSync(process.env.RB_PD_SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `compiler-${name}.png`) }); } } };
}
test('the page in the Settings window: it asks the extension, and Apply and Revert know its changes', async () => {
  const usual = { debug: true, deprecation: true, noWarnings: false, parameters: '', overrides: [] }, state = { compiler: 'Javac', release: true, level: '', levels: [], javac: { ownJdk: true, ...usual }, eclipse: { proceed: true, ...usual } }, asked = [];
  const { createWorkbench } = require('./support/desktop-workbench-harness.js'), flush = async () => { for (let index = 0; index < 6; index++) await new Promise(resolve => setImmediate(resolve)); };
  const answer = async request => { asked.push(JSON.parse(JSON.stringify(request))); return { token: `t${asked.length}`, state: JSON.parse(JSON.stringify(request.state ?? state)), modules: ['core'] }; };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService: { keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {} }, externalCommands: { [SETTINGS]: answer } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'recorded:Build, Execution, Deployment > Compiler > Java Compiler' }); await flush();
  const within = element => element.children.flatMap(child => [child, ...within(child)]), dialog = () => within(workbench.root.querySelector('.rb-settings-backdrop')), named = name => dialog().find(element => element.attributes.get('aria-label') === name), button = text => dialog().find(element => element.tag === 'button' && element.textContent === text);
  const type = text => { const field = named('Additional command line parameters'); field.value = text; field.listeners.get('input')(); };
  assert.deepEqual(asked, [{ action: 'read' }]); assert.equal(button('Apply').disabled, true); type('-parameters'); assert.equal(button('Apply').disabled, false); button('Revert changes').click(); await flush(); assert.equal(button('Apply').disabled, true); assert.equal(named('Additional command line parameters').value, '');
  type('-Werror'); button('Apply').click(); await flush(); assert.deepEqual([asked.length, asked[1].action, asked[1].token, asked[1].state.javac.parameters], [2, 'apply', 't1', '-Werror']); assert.equal(button('Apply').disabled, true);
});

const VERSIONS = 'Per-module bytecode version', PARAMETERS = 'Override compiler parameters per-module';

test('the page shows the file, and Apply writes what was changed', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, field } = view; await page.waitForFunction(() => !document.querySelector('.rb-dbmisc-combo').disabled);
  assert.deepEqual(await field('Project bytecode version:').locator('option').allTextContents(), ['Same as language level', ...LEVELS]); assert.deepEqual(await field('Use compiler:').locator('option').evaluateAll(all => all.map(one => [one.value, one.disabled])), [['Javac', false], ['Eclipse', false], ['Groovy-Eclipse', true]]);
  assert.deepEqual(await page.locator('.rb-dbmisc-box').evaluateAll(all => all.map(one => [one.textContent, one.querySelector('input').checked, one.querySelector('input').disabled])), [["Use '--release' option for cross-compilation (Java 9 and later)", true, false], ['Use compiler from module target JDK when possible', true, true], ['Generate debugging info', true, false], ['Report use of deprecated features', true, false], ['Generate no warnings', false, false]]);
  assert.equal(await view.changed(), false); assert.equal(await view.tool(VERSIONS, 'Remove').isDisabled(), true); await view.shot('empty');
  await field('Project bytecode version:').selectOption('25'); await field('Generate debugging info').uncheck(); await field('Additional command line parameters').fill('-parameters -Xlint:all'); assert.equal(await view.changed(), true);
  // The tools of the tables.
  await view.tool(VERSIONS, 'Add').click(); assert.deepEqual(await view.modules.getByRole('option').allTextContents(), ['core', 'shop', 'web']); await view.shot('modules');
  await view.modules.getByRole('option', { name: 'web' }).click({ modifiers: ['Control'] }); await view.modules.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await view.levels.locator('.rb-dbmisc-row').evaluateAll(all => all.map(row => [row.firstChild.textContent, row.querySelector('select').selectedOptions[0].textContent, row.getAttribute('aria-selected')])), [['core', 'Same as language level', 'true'], ['web', 'Same as language level', 'false']]);
  await field('Target bytecode version: web').focus(); await field('Target bytecode version: web').selectOption('26'); assert.equal(await view.levels.locator('[aria-selected=true]').evaluate(row => row.firstChild.textContent), 'web', 'the row of the field is the chosen one'); assert.equal(await view.tool(VERSIONS, 'Remove').isEnabled(), true);
  await view.tool(PARAMETERS, 'Add').click(); await view.modules.getByRole('listbox').press('End'); await view.modules.getByRole('listbox').press('Enter'); await field('Compilation options: web').fill('-Werror'); await field('Compilation options: web').press('Enter');
  assert.equal(await page.evaluate(() => accepted), 0, 'Enter ends the cell'); assert.equal(await view.overrides.evaluate(table => document.activeElement === table), true); await view.shot('filled');
  assert.equal(await view.apply(), ''); assert.equal(await view.changed(), false);
  assert.equal(view.text(), `${HEAD}  <component name="CompilerConfiguration">\n    <bytecodeTargetLevel target="25">\n      <module name="core" target="" />\n      <module name="web" target="26" />\n    </bytecodeTargetLevel>\n  </component>\n  <component name="JavacSettings">\n    <option name="DEBUGGING_INFO" value="false" />\n    <option name="ADDITIONAL_OPTIONS_STRING" value="-parameters -Xlint:all" />\n    <option name="ADDITIONAL_OPTIONS_OVERRIDE">\n      <module name="web" options="-Werror" />\n    </option>\n  </component>\n</project>\n`);
  // Remove by the key, and Revert.
  await view.levels.locator('.rb-dbmisc-row').first().locator('.rb-dbmisc-cell').first().click(); await view.levels.press('Alt+Delete'); assert.deepEqual(await view.levels.locator('.rb-dbmisc-row').count(), 1); assert.equal(await view.changed(), true);
  await page.evaluate(() => { compiler.reset(); compiler.render(); }); assert.equal(await view.levels.locator('.rb-dbmisc-row').count(), 2); assert.equal(await view.changed(), false); assert.deepEqual(view.failures, []); assert.deepEqual(await view.told(), []);
});

test('each compiler has its own options below the versions', { skip: runtime.skip }, async t => {
  const view = await open(t, { file: `${HEAD}  <component name="EclipseCompilerSettings">\n    <option name="GENERATE_NO_WARNINGS" value="true" />\n    <option name="ADDITIONAL_OPTIONS_STRING" value="-warn:none" />\n  </component>\n  <component name="JavacSettings">\n    <option name="DEPRECATION" value="false" />\n  </component>\n</project>\n` }), { page, field } = view;
  await page.waitForFunction(() => !document.querySelector('.rb-dbmisc-combo').disabled); assert.equal(await field('Report use of deprecated features').isChecked(), false); assert.equal(await field('Additional command line parameters').inputValue(), '');
  await field('Use compiler:').selectOption('Eclipse'); assert.equal(await field('Use compiler:').evaluate(one => document.activeElement === one), true); assert.deepEqual(await page.locator('.rb-dbmisc-heading-text').allTextContents(), ['Eclipse Options']);
  assert.deepEqual([await field('Report use of deprecated features').isChecked(), await field('Generate no warnings').isChecked(), await field('Additional command line parameters').inputValue(), await field('Proceed on errors').isDisabled(), await field('Path to the ECJ compiler').isDisabled()], [true, true, '-warn:none', true, true]); await view.shot('eclipse');
  const low = await view.overrides.boundingBox(), room = await page.locator('.rb-jcp').evaluate(root => root.getBoundingClientRect().bottom); assert.ok(low.y + low.height <= room, JSON.stringify([low, room]));
  assert.equal(await view.apply(), ''); assert.match(view.text(), /<option name="DEFAULT_COMPILER" value="Eclipse" \/>/u); assert.match(view.text(), /<option name="DEPRECATION" value="false" \/>/u); assert.deepEqual(view.failures, []);
});

test('a file that changed meanwhile is not written over, and a page without a project says why', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, field } = view; await page.waitForFunction(() => !document.querySelector('.rb-dbmisc-combo').disabled); await field('Generate no warnings').check();
  const other = `${HEAD}  <component name="JavacSettings">\n    <option name="DEPRECATION" value="false" />\n  </component>\n</project>\n`; fs.mkdirSync(path.dirname(view.own)); fs.writeFileSync(view.own, other); assert.match(await view.apply(), /has changed/u); assert.equal(view.text(), other); assert.equal(await view.changed(), true);
  await page.evaluate(() => compiler.invalidate()); await page.waitForFunction(() => !document.querySelector('.rb-dbmisc-combo').disabled); assert.equal(await view.changed(), false);
  const closed = await open(t, { isTrusted: false }); await closed.page.waitForFunction(() => told.some(Boolean)); assert.match((await closed.told())[0], /^Java Compiler: Open a trusted local project/u); assert.equal(await closed.field('Use compiler:').isDisabled(), true); assert.equal(await closed.changed(), false);
  // The file has the settings of other pages as well, which are no change of this one.
  const beside = await open(t), text = `${HEAD}  <component name="CompilerConfiguration">\n    <excludeFromCompile>\n      <file url="file://$PROJECT_DIR$/Old.java" />\n    </excludeFromCompile>\n  </component>\n</project>\n`; await beside.page.waitForFunction(() => !document.querySelector('.rb-dbmisc-combo').disabled); await beside.field('Generate no warnings').check();
  fs.mkdirSync(path.dirname(beside.own)); fs.writeFileSync(beside.own, text); assert.equal(await beside.apply(), ''); assert.match(beside.text(), /Old\.java[^]*GENERATE_NO_WARNINGS/u);
});
