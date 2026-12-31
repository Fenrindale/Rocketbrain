'use strict';

// Project Structure for modules with a module file (docs/desktop-05730-module-dependencies.md): the window in a browser with the real commands
// behind it. What is chosen there has to be in the files of the project after Apply, and nothing before.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { describeNewModule, describeProjectFolder } = require('../src/java/iml-engine-files');
const { zipArchive } = require('../src/zip-writer');
const { browserRuntime } = require('./helpers/browser-runtime');
const { alpha, iml, library, own, project, roots, sdk, src, structure, tag, tests } = require('./helpers/module-project');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), skip = runtime.skip;
const bundle = () => buildSync({ stdin: { contents: "export * from './rocketbrainProjectStructure'; export * from './rocketbrainStructureControls'; export { keepDialogFocus } from './rocketbrainGitDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
const core = '<orderEntry type="module" module-name="core" />';

/** The project app with real JAR files, the project library beta that no module has, and the modules of `modules`. */
function files(t, modules) {
  const f = project(t, modules), jar = (name, entries) => fs.writeFileSync(f.at('lib', `${name}.jar`), zipArchive(Object.fromEntries(entries.map(entry => [entry, 'x']))));
  for (const name of ['alpha', 'beta', 'gamma']) jar(name, ['greet/Hello.class']); jar('beta-sources', ['greet/Hello.java']);
  fs.writeFileSync(f.at('.idea/libraries/beta.xml'), library('beta', 'beta')); fs.writeFileSync(f.at('tmp/note.txt'), 'x');
  fs.writeFileSync(f.at('src/shop/Main.java'), 'package shop;\nclass Main {}\n');
  return f;
}
async function open(t, f, start, options) {
  const s = structure(t, f, options), browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1040, height: 876 } }), errors = [], calls = [];
  page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench" style="height:800px"></div>`);
  await page.addScriptTag({ content: bundle() });
  await page.exposeFunction('ask', async (name, request) => { calls.push([name, request]); try { return { value: await s.run(name, request ?? undefined) }; } catch (error) { return { error: error.message }; } });
  await page.evaluate(start => {
    const element = (tag, name) => { const item = document.createElement(tag); item.className = name; return item; };
    window.refused = []; window.host = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined, element };
    window.actions = { execute: async (command, request) => { const answer = await ask(command.split('.').pop(), request); if (answer.error) throw Error(answer.error); return answer.value; }, downloadJdk: async () => undefined, refuse: async (title, detail) => { refused.push(`${title}: ${detail}`); }, createModule() {} };
    made.keepDialogFocus(host.root); made.openStructureDialog(host, actions, start);
  }, start);
  await page.locator('.rb-ps-row').first().waitFor();
  const settle = async (read, wanted) => { let last; for (let i = 0; i < 80; i++) { last = await read(); try { assert.deepEqual(last, wanted); return; } catch { await page.waitForTimeout(25); } } assert.deepEqual(last, wanted); };
  const child = name => page.getByRole('dialog', { name, exact: true }), button = (name, within = page.locator('.rb-ps-main')) => within.getByRole('button', { name, exact: true }), text = locator => locator.allInnerTexts().then(rows => rows.map(row => row.replace(/\s+/g, ' ').trim()));
  const popup = () => page.locator('.rb-ps-popup').last();
  return { ...s, page, calls, child, button, settle, tab: name => page.getByRole('tab', { name, exact: true }).click(), category: name => page.locator('.rb-ps-category').getByText(name, { exact: true }).click(),
    rows: () => text(page.locator('.rb-ps-row')), lines: () => text(page.locator('.rb-ps-dependency:not(.rb-ps-dependency-head) .rb-ps-dependency-name')), folders: () => text(page.locator('.rb-ps-main .rb-ps-folders .rb-ps-folder')),
    line: name => page.locator('.rb-ps-dependency').filter({ hasText: name }).first().dispatchEvent('mousedown'), current: () => text(page.locator('.rb-ps-dependency[aria-selected=true] .rb-ps-dependency-name')),
    folder: name => page.locator('.rb-ps-main .rb-ps-folder').filter({ hasText: new RegExp(`^${name.replace(/[\\.]/g, '\\$&')}$`) }).first().dispatchEvent('mousedown'),
    popup: () => text(popup().locator('.rb-ps-popup-row')), choose: name => popup().locator('.rb-ps-popup-row').filter({ hasText: name }).first().click(), focus: () => page.evaluate(() => document.activeElement.getAttribute('aria-label')),
    live: () => popup().locator('.rb-ps-popup-row:not([aria-disabled=true])').allInnerTexts().then(rows => rows.map(row => row.replace(/\s+/g, ' ').trim())),
    // Path of the file chooser: typed, or taken from the tree by `keys`.
    file: async (title, name) => { const dialog = child(title); await dialog.getByLabel('Path', { exact: true }).fill(f.at(...name.split('/'))); await button('OK', dialog).click(); await dialog.waitFor({ state: 'detached' }); },
    apply: async () => { const before = calls.filter(call => call[0] === 'save').length; await button('Apply').click(); await settle(async () => calls.filter(call => call[0] === 'save').length, before + 1); await settle(() => button('Apply').isEnabled(), false); assert.deepEqual(await page.evaluate(() => refused), []); } };
}
const two = t => {
  const f = files(t, { 'app.iml': iml(roots(src, tests), [sdk, own, alpha]), 'core/core.iml': iml(roots(src), [sdk, own]) });
  fs.mkdirSync(f.at('core/src'), { recursive: true }); assert.equal(describeProjectFolder(f.root) && describeNewModule({ folder: f.at('core'), name: 'core' }), true);
  return f;
};
const order = f => tag(f.read('app.iml'), 'orderEntry');

test('Escape closes a window after its Apply, which is switched off and leaves the focus nowhere', { skip }, async t => {
  const f = two(t), view = await open(t, f, { section: 'modules' }), { page } = view;
  await view.tab('Dependencies'); await view.line('alpha'); await view.button('Remove', page.locator('.rb-ps-dependency-box')).click(); await view.apply();
  await view.settle(() => page.evaluate(() => document.activeElement === document.body), true); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rb-ps-main').count(), 0);
  // Settings and its like stand in a layer of another name.
  await page.evaluate(() => {
    const layer = document.createElement('div'); layer.className = 'rb-clone-backdrop rb-settings-backdrop'; layer.innerHTML = '<div class="rb-settings-dialog" role="dialog"><button>Apply</button></div>'; host.root.append(layer);
    layer.firstChild.addEventListener('keydown', event => { if (event.key === 'Escape') layer.remove(); }); const button = layer.querySelector('button'); button.focus(); button.disabled = true;
  });
  await view.settle(() => page.evaluate(() => document.activeElement === document.body), true); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rb-settings-backdrop').count(), 0);
});

test('Dependencies: a module, a library and files are added under the chosen line, moved, given a scope, exported and removed', { skip }, async t => {
  const f = two(t), before = f.read('app.iml'), view = await open(t, f, { section: 'modules' }, { folders: ['.', 'core'] }), { page, child, button } = view, box = page.locator('.rb-ps-dependency-box');
  const live = async () => (await Promise.all(['Remove', 'Up', 'Down', 'Edit'].map(async name => await button(name, box).isEnabled() ? name : ''))).filter(Boolean);
  assert.deepEqual(await view.rows(), ['app', 'core']); await view.tab('Dependencies');
  assert.deepEqual(await view.lines(), ['21 (Temurin 21)', '<Module source>', 'alpha']); assert.deepEqual(await view.current(), ['21 (Temurin 21)']); assert.deepEqual(await live(), ['Down']);
  // 3: the other module comes under the SDK, and Alt+Down takes it below the sources.
  await button('Add', box).click(); assert.deepEqual(await view.live(), ['1 JARs or Directories…', '2 Library…', '3 Module Dependency…']); await page.keyboard.press('3');
  assert.deepEqual(await child('Choose Modules').getByRole('option').allInnerTexts(), ['core']); await page.keyboard.press('Enter');
  await view.settle(view.lines, ['21 (Temurin 21)', 'core', '<Module source>', 'alpha']); assert.equal(await view.focus(), 'Dependencies'); assert.deepEqual(await view.current(), ['core']);
  assert.deepEqual(await live(), ['Remove', 'Up', 'Down']); await page.keyboard.press('Alt+ArrowDown'); assert.deepEqual(await view.lines(), ['21 (Temurin 21)', '<Module source>', 'core', 'alpha']);
  await page.getByLabel('Scope of core').click(); assert.deepEqual(await view.popup(), ['Compile', 'Test', 'Runtime', 'Provided']); await view.choose('Runtime'); await page.getByLabel('Export core').check();
  await view.settle(() => page.getByLabel('Scope of core').innerText(), 'Runtime'); assert.equal(await page.getByLabel('Export core').isChecked(), true);
  // There is no other module now. 2: the library that this module does not have.
  await button('Add', box).click(); assert.deepEqual(await view.live(), ['1 JARs or Directories…', '2 Library…']); await page.keyboard.press('2');
  assert.deepEqual(await child('Choose Libraries').locator('.rb-ps-choice > *').allInnerTexts(), ['Project Libraries', 'beta']); await button('Add Selected', child('Choose Libraries')).click();
  // 1: a JAR file, then one with its sources, then a folder that says nothing about itself.
  await view.settle(view.current, ['beta']); await button('Add', box).click(); await page.keyboard.press('1'); await view.file('Attach Files or Directories', 'lib/gamma.jar'); await view.settle(view.current, [`gamma.jar (${f.at('lib')})`]);
  await page.keyboard.press('Alt+Insert'); await page.keyboard.press('1'); await view.file('Attach Files or Directories', 'tmp'); const kinds = child('Choose Categories of Selected Files');
  assert.deepEqual(await kinds.getByRole('option').allInnerTexts(), ['Classes', 'External Annotations', 'Jar Directory', 'JavaDocs', 'Native Library Location', 'Source Archive Directory', 'Sources']);
  assert.deepEqual(await kinds.locator('[aria-disabled=true]').allInnerTexts(), ['External Annotations', 'Native Library Location']); await button('OK', kinds).click(); await view.settle(view.current, [f.at('tmp')]);
  await view.line('alpha'); await page.keyboard.press('Alt+Delete'); assert.deepEqual(await view.lines(), ['21 (Temurin 21)', '<Module source>', 'core', 'beta', `gamma.jar (${f.at('lib')})`, f.at('tmp')]); assert.deepEqual(await view.current(), [f.at('tmp')], 'the last line is chosen after the last one went');
  await button('Up', box).click(); assert.equal(f.read('app.iml'), before, 'nothing is written before Apply'); assert.equal(await button('Cancel').count(), 1);
  await view.apply();
  assert.deepEqual(order(f), [sdk, own, '<orderEntry type="module" module-name="core" exported="" scope="RUNTIME" />', '<orderEntry type="library" name="beta" level="project" />', '<orderEntry type="module-library">', '<orderEntry type="module-library">']);
  assert.match(f.read('app.iml'), /\$MODULE_DIR\$\/tmp"[\s\S]+gamma\.jar!\//u); assert.deepEqual(await view.current(), [f.at('tmp')]);
  assert.equal(await button('Close', page.locator('.rb-ps-footer')).count(), 1, 'there is nothing to cancel after Apply');
  // The library of the module gets a name in its own dialog.
  await page.locator('.rb-ps-dependency').filter({ hasText: 'gamma.jar' }).dispatchEvent('mousedown'); await page.locator('.rb-ps-dependency').filter({ hasText: 'gamma.jar' }).dispatchEvent('dblclick');
  await child('Configure Module Library').waitFor(); await page.keyboard.press('Escape'); await child('Configure Module Library').waitFor({ state: 'detached' }); assert.equal(await page.locator('.rb-ps-main').count(), 1, 'Escape ends the upper dialog only');
});

test('Dependencies: Edit, Navigate and the menu of a line; a name that leads nowhere is red; Cancel changes nothing', { skip }, async t => {
  const f = two(t); fs.writeFileSync(f.at('app.iml'), iml(roots(src), [sdk, own, alpha, core, '<orderEntry type="library" name="lost" level="project" />', '<orderEntry type="module" module-name="away" />', '<orderEntry type="module-library"><library><CLASSES><root url="jar://$MODULE_DIR$/lib/gamma.jar!/" /></CLASSES></library></orderEntry>']));
  const view = await open(t, f, { section: 'modules' }, { folders: ['.', 'core'] }), { page, child, button } = view, before = f.read('app.iml'), box = page.locator('.rb-ps-dependency-box'); await view.tab('Dependencies');
  assert.deepEqual(await page.locator('.rb-ps-dependency .rb-ps-error').allInnerTexts(), ['lost', 'away']);
  // A library of the module: its name, and its sources beside the classes.
  await view.line('gamma.jar'); await button('Edit', box).click(); const own_ = child('Configure Module Library'); assert.equal(await own_.getByRole('combobox').count(), 0); await own_.getByLabel('Name', { exact: true }).fill('greetings');
  await button('Add', own_).click(); await view.file("Attach Files or Directories to Library 'greetings'", 'lib/beta-sources.jar'); await view.settle(() => own_.locator('.rb-ps-library .rb-ps-folder').allInnerTexts(), ['Classes', f.at('lib/gamma.jar'), 'Sources', f.at('lib/beta-sources.jar')]);
  await button('OK', own_).click(); await view.settle(view.current, ['greetings']);
  // Cancel leaves the focus on the button, and the keys of the table work from there.
  await button('Edit', box).click(); await page.keyboard.press('Escape'); assert.equal(await view.focus(), 'Edit'); await page.keyboard.press('Alt+Insert'); await view.settle(async () => (await view.popup()).length, 3); await page.keyboard.press('Escape');
  // A library of the project keeps its name to itself.
  await view.line('alpha'); await button('Edit', box).click(); const shared = child('Configure Project Library'), name = shared.getByLabel('Name', { exact: true }); await name.fill('beta'); assert.equal(await button('OK', shared).isEnabled(), false);
  assert.match(await shared.locator('.rb-ps-text-note').innerText(), /^A library named beta/u); await name.fill('first'); await page.keyboard.press('Enter'); await view.settle(view.current, ['first']);
  await page.locator('.rb-ps-dependency').filter({ hasText: 'first' }).click({ button: 'right' }); assert.deepEqual(await view.popup(), ['Edit…', 'Remove Alt+Delete', 'Navigate F4', 'Find Usages Alt+F7', 'Analyze This Dependency', 'Copy to Module Libraries…']);
  assert.deepEqual(await view.live(), ['Edit…', 'Remove Alt+Delete', 'Navigate F4']); await view.choose('Navigate'); await view.settle(view.rows, ['beta', 'first']); assert.equal(await page.locator('.rb-ps-row[aria-selected=true]').innerText(), 'first');
  await button('Back').click(); await view.line('core'); await page.keyboard.press('F4'); await view.settle(() => page.locator('.rb-ps-row[aria-selected=true]').innerText(), 'core');
  await view.apply(); assert.match(f.read('app.iml'), /<library name="greetings">[\s\S]+beta-sources\.jar!\//u); assert.equal(order(f)[2], '<orderEntry type="library" name="first" level="project" />'); assert.deepEqual(fs.readdirSync(f.at('.idea/libraries')).sort(), ['beta.xml', 'first.xml']);
  const now = f.read('app.iml'); assert.notEqual(now, before); await view.line('<Module source>'); await page.keyboard.press('Alt+ArrowUp'); await button('Cancel').click(); assert.equal(await page.locator('.rb-ps-main').count(), 0); assert.equal(f.read('app.iml'), now);
});

test('Dependencies: a new library is made on the way, for the module or for the project', { skip }, async t => {
  const f = files(t); fs.writeFileSync(f.at('app.iml'), iml(roots(src), [sdk, own, alpha, '<orderEntry type="library" name="beta" level="project" />']));
  const view = await open(t, f, { section: 'modules' }), { page, child, button } = view, box = page.locator('.rb-ps-dependency-box'), dialog = child('Configure Library'); await view.tab('Dependencies');
  // With every project library in the module the kinds of a new one come at once.
  await view.line('<Module source>'); await button('Add', box).click(); assert.deepEqual(await view.live(), ['1 JARs or Directories…', '2 Library…']); await page.keyboard.press('2'); await view.settle(() => page.locator('.rb-ps-popup-title').allInnerTexts(), ['Select Library Type']); assert.deepEqual(await view.live(), ['Java']); await page.keyboard.press('Enter');
  await view.file('Select Library Files', 'lib/gamma.jar'); assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'gamma'); assert.equal(await dialog.getByLabel('Level').innerText(), 'Project Library'); await button('OK', dialog).click(); await view.settle(view.current, ['gamma']);
  await button('Add', box).click(); await page.keyboard.press('2'); await page.keyboard.press('Enter'); await view.file('Select Library Files', 'lib/gamma.jar'); assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'gamma2', 'the name is taken');
  await dialog.getByLabel('Level').click(); assert.deepEqual(await view.live(), ['Module Library', 'Project Library']); await view.choose('Module Library'); await dialog.getByLabel('Name', { exact: true }).fill('mine'); await button('OK', dialog).click(); await view.settle(view.lines, ['21 (Temurin 21)', '<Module source>', 'gamma', 'mine', 'alpha', 'beta']);
  await view.apply(); assert.deepEqual(order(f), [sdk, own, '<orderEntry type="library" name="gamma" level="project" />', '<orderEntry type="module-library">', alpha, '<orderEntry type="library" name="beta" level="project" />']);
  assert.match(f.read('app.iml'), /<library name="mine">/u); assert.match(f.read('.idea/libraries/gamma.xml'), /gamma\.jar!\//u); assert.ok(!fs.existsSync(f.at('.idea/libraries/mine.xml')));
});

test('Libraries: new from files and into modules, renamed, roots added and removed, copied, deleted after a question', { skip }, async t => {
  const f = two(t), view = await open(t, f, { section: 'libraries' }, { folders: ['.', 'core'] }), { page, child, button } = view, middle = page.locator('.rb-ps-middle'), details = page.locator('.rb-ps-details'), libraries = () => fs.readdirSync(f.at('.idea/libraries')).sort();
  const tree = () => details.locator('.rb-ps-library .rb-ps-folder').allInnerTexts(), root = name => details.locator('.rb-ps-library .rb-ps-folder').filter({ hasText: name }).first().dispatchEvent('mousedown');
  assert.deepEqual(await view.rows(), ['alpha', 'beta']); assert.deepEqual(await tree(), ['Classes', f.at('lib/alpha.jar')]);
  await button('Add', middle).click(); assert.deepEqual(await view.live(), ['Java']); await view.choose('Java'); await view.file('Select Library Files', 'lib/gamma.jar');
  assert.deepEqual(await child('Choose Modules').getByRole('option').allInnerTexts(), ['app', 'core']); await child('Choose Modules').getByRole('option').last().click(); await button('OK', child('Choose Modules')).click();
  await view.settle(view.rows, ['alpha', 'beta', 'gamma']); await details.getByLabel('Name', { exact: true }).fill('gam two'); assert.deepEqual(await view.rows(), ['alpha', 'beta', 'gam two']);
  await button('Add', details).click(); await view.file("Attach Files or Directories to Library 'gam two'", 'lib/beta-sources.jar'); await view.settle(tree, ['Classes', f.at('lib/gamma.jar'), 'Sources', f.at('lib/beta-sources.jar')]);
  await button('Specify Documentation URL…', details).click(); const url = child('Specify Documentation URL'); assert.equal(await button('OK', url).isEnabled(), false); await url.getByLabel('URL', { exact: true }).fill('https://docs.example/api'); await button('OK', url).click(); await view.settle(async () => (await tree()).slice(4), ['JavaDocs', 'https://docs.example/api']);
  assert.equal(await button('Exclude', details).isEnabled(), false); await view.apply(); assert.deepEqual(libraries(), ['alpha.xml', 'beta.xml', 'gam_two.xml']);
  assert.match(f.read('.idea/libraries/gam_two.xml'), /<library name="gam two">[\s\S]+gamma\.jar[\s\S]+https:\/\/docs\.example\/api[\s\S]+beta-sources\.jar/u); assert.equal(tag(f.read('core/core.iml'), 'orderEntry').at(-1), '<orderEntry type="library" name="gam two" level="project" />'); assert.equal(order(f).length, 3);
  // The library stays chosen; a root goes.
  assert.equal(await page.locator('.rb-ps-row[aria-selected=true]').innerText(), 'gam two'); await root('docs.example'); await button('Remove', details).click(); await root('beta-sources'); await page.keyboard.press('Alt+Delete'); assert.deepEqual(await tree(), ['Classes', f.at('lib/gamma.jar')]);
  await button('Copy', middle).click(); assert.equal(await child('Copy Library').getByLabel('Name', { exact: true }).inputValue(), 'gam two2'); await child('Copy Library').getByLabel('Name', { exact: true }).fill('beta'); assert.equal(await button('OK', child('Copy Library')).isEnabled(), false); await child('Copy Library').getByLabel('Name', { exact: true }).fill('copy'); await page.keyboard.press('Enter');
  await view.settle(view.rows, ['alpha', 'beta', 'copy', 'gam two']);
  await page.locator('.rb-ps-row').filter({ hasText: 'copy' }).click({ button: 'right' }); assert.deepEqual(await view.popup(), ['New Project Library', 'Delete Alt+Delete', 'Copy…', 'Move to Global Libraries…', 'Add to Modules…', 'Refresh Library Roots', 'Convert to Repository Library…', 'Find Usages Alt+F7']);
  assert.deepEqual(await view.live(), ['New Project Library', 'Delete Alt+Delete', 'Copy…', 'Add to Modules…']); await view.choose('Add to Modules…'); await button('OK', child('Choose Modules')).click();
  // alpha is used by app: it goes from there too, or not at all.
  await page.locator('.rb-ps-row').filter({ hasText: 'alpha' }).dispatchEvent('mousedown'); await button('Delete', middle).click(); assert.match(await child('Remove Library').innerText(), /'alpha' is a dependency of app\./u); await button('Cancel', child('Remove Library')).click(); assert.equal((await view.rows()).length, 4);
  await page.locator('.rb-ps-list').focus(); await page.keyboard.press('Alt+Delete'); await button('OK', child('Remove Library')).click(); await view.settle(view.rows, ['beta', 'copy', 'gam two']); await button('Delete', middle).click(); await view.settle(view.rows, ['copy', 'gam two']);
  await view.apply(); assert.deepEqual(libraries(), ['copy.xml', 'gam_two.xml']); assert.deepEqual(order(f), [sdk, own, '<orderEntry type="library" name="copy" level="project" />']); assert.doesNotMatch(f.read('.idea/libraries/gam_two.xml'), /docs\.example|beta-sources/u);
  await view.category('Global Libraries'); await button('Add', middle).click(); assert.deepEqual(await view.live(), []);
});

test('Sources: every kind of folder by button, key and menu, generated sources, name patterns and a new directory', { skip }, async t => {
  const f = files(t); fs.mkdirSync(f.at('gen')); fs.mkdirSync(f.at('res')); const view = await open(t, f, { section: 'modules' }), { page, child, button } = view, side = page.locator('.rb-ps-roots');
  const marks = () => page.locator('.rb-ps-mark').evaluateAll(items => items.map(item => `${item.textContent}${item.disabled ? ' off' : ''}${item.getAttribute('aria-pressed') === 'true' ? ' on' : ''}`)), groups = () => side.locator('.rb-ps-root-group, .rb-ps-root-folder').allInnerTexts(), mark = name => page.locator('.rb-ps-mark').getByText(name, { exact: true }).click();
  await view.settle(view.folders, [f.root, '.idea', 'gen', 'lib', 'res', 'src', 'test', 'tmp']); assert.deepEqual(await marks(), ['Sources off', 'Tests off', 'Resources off', 'Test Resources off', 'Excluded off']);
  await view.folder(f.root); assert.deepEqual(await marks(), ['Sources', 'Tests', 'Resources', 'Test Resources', 'Excluded off']);
  await view.folder('gen'); await page.keyboard.press('Alt+s'); assert.deepEqual((await marks())[0], 'Sources on'); await page.keyboard.press('Alt+t'); assert.deepEqual((await marks()).slice(0, 2), ['Sources', 'Tests on']); assert.equal(await view.focus(), 'Content root');
  await view.folder('res'); await mark('Resources'); assert.equal((await marks())[2], 'Resources on'); await mark('Test Resources'); await view.folder('tmp'); await page.keyboard.press('Alt+e'); assert.equal((await marks())[4], 'Excluded on');
  assert.deepEqual(await groups(), ['Source Folders', 'src', 'Test Source Folders', 'test', 'gen', 'Test Resource Folders', 'res', 'Excluded Folders', 'tmp']);
  // For generated sources stays when the kind of the root changes.
  await side.locator('.rb-ps-root-row').filter({ hasText: 'gen' }).getByRole('button', { name: 'Edit properties' }).click(); const edit = child('Edit Root Properties'); assert.equal(await edit.getByLabel('Package prefix').isEnabled(), false); await edit.getByLabel('For generated sources').check(); await button('OK', edit).click();
  await view.settle(async () => (await groups())[4], 'gen [generated]'); await view.folder('gen'); await mark('Sources');
  // The menu of a folder has the same kinds; a new directory is on the disk at once.
  await page.locator('.rb-ps-main .rb-ps-folder').filter({ hasText: /^lib$/ }).click({ button: 'right' }); assert.deepEqual(await view.popup(), ['Sources', 'Tests', 'Resources', 'Test Resources', 'Excluded', 'New Directory…', 'Select Directory in Project View F4']); await view.choose('New Directory…');
  await child('New Directory').getByLabel('Name', { exact: true }).fill('made'); await page.keyboard.press('Enter'); await view.settle(async () => (await view.folders()).includes('made'), true); assert.ok(fs.existsSync(f.at('lib/made'))); await page.locator('.rb-ps-main .rb-ps-folder').filter({ hasText: /^made$/ }).click({ button: 'right' }); await view.choose('Resources');
  await page.getByLabel('Exclude files', { exact: true }).fill('*.bak; *~'); await side.getByRole('button', { name: 'Unmark Tests' }).click(); assert.equal(await page.getByLabel('Exclude files', { exact: true }).inputValue(), '*.bak;*~'); await view.apply();
  assert.deepEqual([...tag(f.read('app.iml'), 'sourceFolder'), ...tag(f.read('app.iml'), 'excludeFolder'), ...tag(f.read('app.iml'), 'excludePattern')], [src, '<sourceFolder url="file://$MODULE_DIR$/gen" isTestSource="false" generated="true" />', '<sourceFolder url="file://$MODULE_DIR$/res" type="java-test-resource" />', '<sourceFolder url="file://$MODULE_DIR$/lib/made" type="java-resource" />',
    '<excludeFolder url="file://$MODULE_DIR$/tmp" />', '<excludePattern pattern="*.bak" />', '<excludePattern pattern="*~" />']);
  await side.getByRole('button', { name: 'Include' }).click(); await view.folder('gen'); await mark('Sources'); assert.equal((await marks())[0], 'Sources'); await view.apply(); assert.deepEqual([tag(f.read('app.iml'), 'excludeFolder').length, tag(f.read('app.iml'), 'sourceFolder').length], [0, 3]);
});

test('Sources: a second content root finds its sources, has its own folders and is taken out after a question', { skip }, async t => {
  const f = files(t, { 'app/app.iml': iml(roots(src), [sdk, own]), 'app.iml': iml(['<content url="file://$MODULE_DIR$/tmp" />'], [sdk, own]) }); fs.mkdirSync(f.at('extra/com/shop'), { recursive: true }); fs.writeFileSync(f.at('extra/com/shop/Extra.java'), 'package com.shop;\nclass Extra {}\n');
  const view = await open(t, f, { section: 'modules' }), { page, child, button } = view, titles = () => page.locator('.rb-ps-root-title').evaluateAll(items => items.map(item => item.title)), tree = child('Select Content Root Directory').getByRole('tree');
  assert.deepEqual(await titles(), [f.at('tmp')]); await page.getByRole('button', { name: 'Add Content Root' }).click();
  // The chooser starts at the content root and works from the keyboard; files are not offered.
  await view.settle(() => tree.locator('[aria-selected=true]').allInnerTexts(), ['tmp']); assert.equal(await tree.getByText('note.txt').count(), 0); const at = () => tree.locator('[aria-selected=true]').innerText();
  for (let step = 0; step < 8 && await at() !== 'extra'; step++) await page.keyboard.press('ArrowUp'); assert.equal(await child('Select Content Root Directory').getByLabel('Path', { exact: true }).inputValue(), f.at('extra').replace(/^[a-z]:/u, drive => drive.toUpperCase())); await page.keyboard.press('Enter');
  await view.settle(titles, [f.at('tmp'), f.at('extra')]); assert.deepEqual(await page.locator('.rb-ps-root-folder').allInnerTexts(), ['.']); await view.settle(view.folders, [f.at('extra'), 'com']); await page.getByLabel('Exclude files', { exact: true }).fill('*.old');
  await page.locator('.rb-ps-root-title').first().dispatchEvent('mousedown'); assert.equal(await page.getByLabel('Exclude files', { exact: true }).inputValue(), ''); assert.equal(await page.locator('.rb-ps-content.rb-ps-off').count(), 1); await view.apply();
  assert.match(f.read('app.iml'), /<content url="file:\/\/\$MODULE_DIR\$\/extra">\n {6}<sourceFolder url="file:\/\/\$MODULE_DIR\$\/extra" isTestSource="false" \/>\n {6}<excludePattern pattern="\*\.old" \/>/u);
  const remove = page.locator('.rb-ps-content').first().getByRole('button', { name: 'Remove content entry' }); await remove.click(); await button('No', child('Remove Content Root')).click(); assert.equal((await titles()).length, 2); await remove.click(); await button('Yes', child('Remove Content Root')).click(); await view.settle(titles, [f.at('extra')]); await view.apply(); assert.doesNotMatch(f.read('app.iml'), /tmp/u);
});

test('modules that the engine reads as one project are listed for themselves; an untrusted project only shows', { skip }, async t => {
  const f = files(t, { 'one/one.iml': iml(roots(src), [sdk, own, alpha]), 'two/two.iml': iml(roots(src), [sdk, own]), 'app.iml': iml([], []) }); fs.rmSync(f.at('app.iml')); fs.writeFileSync(f.at('.idea/modules.xml'), f.read('.idea/modules.xml').replace(/ *<module fileurl="file:\/\/\$PROJECT_DIR\$\/app\.iml"[^\n]+\n/u, '')); for (const name of ['one', 'two']) fs.mkdirSync(f.at(name, 'src'), { recursive: true });
  f.read = (read => file => file === 'app.iml' ? '' : read(file))(f.read); const view = await open(t, f, { section: 'modules' }), { page, button } = view;
  assert.deepEqual(await view.rows(), ['one', 'two']); assert.equal(await page.getByLabel('Language level').isEnabled(), false); await view.tab('Dependencies'); await button('Add', page.locator('.rb-ps-dependency-box')).click(); assert.deepEqual(await view.live(), ['1 JARs or Directories…', '2 Library…']); await page.keyboard.press('Escape');
  await page.getByLabel('Export alpha').check(); await view.apply(); assert.match(f.read('one/one.iml'), /<orderEntry type="library" exported="" name="alpha" level="project" \/>/u);
  await view.category('Artifacts'); await page.locator('.rb-ps-category[aria-selected=true]').getByText('Artifacts').waitFor();
  const shown = await open(t, files(t), { section: 'modules' }, { isTrusted: false }); assert.deepEqual(await shown.page.locator('.rb-ps-mark:not(:disabled)').count(), 0); await shown.tab('Dependencies');
  assert.equal(await shown.page.getByLabel('Export alpha').isEnabled(), false); assert.equal(await shown.page.getByLabel('Scope of alpha').isEnabled(), false); await shown.line('alpha'); for (const name of ['Remove', 'Up', 'Down', 'Edit']) assert.equal(await shown.button(name, shown.page.locator('.rb-ps-dependency-box')).isEnabled(), false);
});
