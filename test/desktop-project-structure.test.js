'use strict';

// File > Project Structure… and Build > Build Artifacts… (desktop/workbench/rocketbrainProjectStructure.ts): the pages in a browser at the
// recorded places, what Apply sends to the Java engine, and the menu entries of the workbench.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = options => buildSync({ stdin: { contents: "export * from './rocketbrainProjectStructure';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, ...options }).outputFiles[0].text;
const module_ = { exports: {} };
new Function('module', 'exports', bundle({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { structureArtifactName, newStructureArtifact, structureShortPath, structureRelative, structureLevels } = module_.exports;
const runtime = browserRuntime(), skip = runtime.skip;

const root = 'D:\\work\\demo', jdk = 'C:\\jdks\\jdk-21', older = 'C:\\jdks\\jdk-17';
const source = (folder, kind, at = root) => ({ path: `${at}\\${folder}`, name: folder, scope: kind === 'test' ? 'test' : 'main', generated: false, unavailable: false, kind });
const moduleAt = (id, name, at, values) => ({ id, uri: `file:///${id}`, root: at, name, tool: 'java', jdk, languageLevel: '21', ownLevel: false, outputRoots: [`${at}\\bin`], testOutputRoots: [], excluded: [], sourceRoots: [], libraries: [],
  facets: [], editableSources: true, revision: `${id}-1`, artifactRevision: `${id}-a`, artifacts: [], ...values });
const saved = { id: 'a1', name: 'old:jar', jarName: 'old.jar', moduleUri: 'file:///one', mainClass: '', libraryMode: 'copy', includeTests: false, manifestDirectory: root, outputDirectory: `${root}\\out\\artifacts\\old_jar` };
const model = () => ({ name: 'demo', restricted: false, problem: null, languageLevel: '', projectSdk: jdk, download: { version: '25', vendor: 'Eclipse Temurin', location: 'C:\\jdks' },
  sdks: [{ name: '17', detail: 'Oracle OpenJDK 17', path: older, major: 17 }, { name: '21', detail: 'Oracle OpenJDK 21', path: jdk, major: 21 }],
  projects: [moduleAt('one', 'demo', root, { sourceRoots: [source('src', 'source'), source('test', 'test')], excluded: [`${root}\\build`],
    libraries: [{ name: 'tools', path: `${root}\\lib\\tools.jar`, scope: 'Compile' }, { name: 'checks', path: `${root}\\lib\\checks.jar`, scope: 'Test' }, { name: 'web', path: `${root}\\web\\bin`, scope: 'Compile', module: 'two' }] }),
  moduleAt('two', 'web', `${root}\\web`, { tool: 'maven', editableSources: false, languageLevel: '17', facets: [{ id: 'spring', name: 'Spring' }], sourceRoots: [source('src', 'source', `${root}\\web`)] })] });

test('names, paths and levels of the dialog', () => {
  assert.equal(structureArtifactName('demo', []), 'demo:jar');
  assert.equal(structureArtifactName('demo', ['Demo:JAR', 'demo:jar2']), 'demo:jar3');
  assert.equal(structureShortPath('d:\\work\\demo'), 'D:\\work\\demo');
  assert.equal(structureShortPath('D:\\Workspace\\Rocketbrain\\_local\\orig-idea\\projects\\ps-observe'), 'D:\\Workspace\\...\\projects\\ps-observe');
  assert.equal(structureRelative(root, 'd:/work/demo/src/main'), 'src/main');
  assert.equal(structureRelative(root, 'D:\\work\\demo2\\src'), 'D:\\work\\demo2\\src');
  const made = newStructureArtifact(model().projects[0], 'demo:jar', { mainClass: 'demo.App', extract: true, tests: false, manifest: '', all: true, project: 'My shop' });
  assert.deepEqual(made, { id: '', name: 'demo:jar', jarName: 'My_shop.jar', moduleUri: 'file:///one', allModules: true, mainClass: 'demo.App', libraryMode: 'extract', includeTests: false, manifestDirectory: root, outputDirectory: `${root}\\out\\artifacts\\demo_jar` });
  assert.equal(structureLevels.length, 37);
  assert.deepEqual(structureLevels.filter(([, , live]) => live).map(([id]) => Number(id)), Array.from({ length: 20 }, (_, index) => 27 - index));
});

async function open(t, { change = value => value, start, popup = false } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1040, height: 876 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style><button id="before">before</button><div class="monaco-workbench rb-workbench" style="height:800px"></div>`);
  await page.addScriptTag({ content: bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([model, start, popup]) => {
    document.getElementById('before').focus();
    window.calls = []; window.model = model; window.answer = {};
    const element = (tag, name) => { const item = document.createElement(tag); item.className = name; return item; };
    window.host = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined, element };
    const execute = async (command, request) => {
      const id = command.split('.').pop();
      calls.push([id, request]);
      if (id in answer) { const value = typeof answer[id] === 'function' ? answer[id](request) : answer[id]; if (value instanceof Error) throw value; return value; }
      if (id === 'open') return structuredClone(window.model);
      if (id === 'folders') return request.directory.endsWith('demo') ? ['build', 'more', 'src', 'test'].map(name => ({ name, path: `${request.directory}\\${name}`, folders: name === 'src' }))
        : request.directory.endsWith('web') ? [{ name: 'src', path: `${request.directory}\\src`, folders: false }] : [{ name: 'app', path: `${request.directory}\\app`, folders: false }];
      if (id === 'sdkContents') return { classpath: [`${request.path}!\\java.base`], sourcepath: [`${request.path}\\lib\\src.zip!\\java.base`] };
      if (id === 'mainClasses') return request.projectUri.endsWith('one') ? ['demo.App', 'demo.Tool'] : ['web.Main'];
      if (id === 'save') return { status: 'applied', artifacts: [], model: structuredClone(window.model) };
      return undefined;
    };
    window.actions = { execute, download: async info => { calls.push(['ask download', info.version]); return window.accept === true; }, refuse: async (title, detail) => { calls.push(['refuse', title, detail]); }, createModule: id => { calls.push(['module', id]); } };
    if (popup) void made.showBuildArtifacts(host, actions, message => calls.push(['report', message])); else made.openStructureDialog(host, actions, start);
  }, [change(model()), start, popup]);
  await page.waitForFunction(() => calls.length > 0);
  await page.waitForTimeout(30);
  const button = (name, within = page.locator('.rb-ps-main')) => within.getByRole('button', { name, exact: true });
  return { page, button, combo: name => page.getByRole('combobox', { name, exact: true }), calls: id => page.evaluate(id => calls.filter(call => !id || call[0] === id), id),
    category: name => page.locator('.rb-ps-category').getByText(name, { exact: true }).click(), tab: name => page.getByRole('tab', { name, exact: true }).click(),
    rows: () => page.locator('.rb-ps-row').allInnerTexts(), pick: async name => { await page.locator('.rb-ps-row').filter({ hasText: name }).first().dispatchEvent('mousedown'); },
    popup: () => page.locator('.rb-ps-popup').last().locator('.rb-ps-popup-row').allInnerTexts(), choose: name => page.locator('.rb-ps-popup').last().locator('.rb-ps-popup-row').filter({ hasText: name }).first().click(),
    box: async selector => { const box = await page.locator(selector).first().boundingBox(); return [box.x, box.y, box.width, box.height].map(Math.round); } };
}

test('the dialog has the recorded columns and categories, and comes back on the page last shown', { skip }, async t => {
  const view = await open(t), { page } = view;
  assert.deepEqual((await view.box('.rb-ps-main')).slice(2), [1024, 860]);
  assert.deepEqual(await page.locator('.rb-ps-category').allInnerTexts(), ['Project', 'Modules', 'Libraries', 'Facets', 'Artifacts', 'SDKs', 'Global Libraries', 'Problems']);
  const [x, y] = await view.box('.rb-ps-main'), at = box => [box[0] - x, box[1] - y, box[2], box[3]];
  assert.deepEqual(at(await view.box('.rb-ps-category >> nth=1')), [9, 120, 137, 24]);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Project');
  assert.equal(await view.button('Apply').isEnabled(), false);
  assert.equal(await view.button('Back').isEnabled(), false);
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await view.rows(), ['demo', 'web']);
  assert.deepEqual(at(await view.box('.rb-ps-row')), [166, 70, 150, 24]);
  await view.category('Problems');
  assert.equal(await page.locator('.rb-ps-details').innerText(), '');
  await view.button('Back').click();
  assert.equal(await page.locator('.rb-ps-category[aria-selected=true]').innerText(), 'Modules');
  await view.button('Forward').click();
  assert.equal(await page.locator('.rb-ps-category[aria-selected=true]').innerText(), 'Problems');
  await view.category('SDKs');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-ps-main').count(), 0);
  assert.equal(await page.evaluate(() => `${document.activeElement.id} ${host.closeDialog}`), 'before undefined');
  await page.evaluate(() => made.openStructureDialog(host, actions));
  assert.equal(await page.locator('.rb-ps-category[aria-selected=true]').innerText(), 'SDKs');
  assert.deepEqual(await view.calls('save'), []);
});

test('Project: the SDK and the language level are staged, and a plain module that follows the project gets the new level', { skip }, async t => {
  const view = await open(t), { page } = view, text = async () => (await view.combo('SDK').innerText()).replace(/\s+/g, ' ');
  assert.equal(await text(), '21 Oracle OpenJDK 21');
  await view.combo('SDK').click();
  assert.deepEqual((await view.popup()).map(row => row.replace(/\s+/g, ' ')), ['<No SDK>', '17 Oracle OpenJDK 17', '21 Oracle OpenJDK 21', 'Download JDK…', 'Add JDK from disk…']);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  assert.equal(await text(), '17 Oracle OpenJDK 17');
  await view.combo('Language level').click();
  const levels = await view.popup();
  assert.equal(levels.length, 38);
  assert.deepEqual(levels.slice(0, 2), ['SDK default', '27 - No new language features']);
  assert.deepEqual(await page.locator('.rb-ps-popup-heading').allInnerTexts(), ['Supported Versions', 'Experimental Versions', 'Unsupported Versions']);
  assert.deepEqual(await page.locator('.rb-ps-popup-row.rb-ps-bold').allInnerTexts().then(rows => rows.map(row => row.split(' ')[0])), ['25', '21', '17', '11', '8']);
  await page.locator('.rb-ps-popup-row').filter({ hasText: '21 (Preview)' }).dispatchEvent('click');
  assert.equal(await page.locator('.rb-ps-popup').count(), 1, 'a level the engine cannot compile stays in the list');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-ps-main').count(), 1, 'Escape closes the list only');
  await view.button('Apply').click();
  assert.deepEqual(await view.calls('save'), [['save', { modules: [{ uri: 'file:///one', revision: 'one-1', add: [], remove: [], level: '17' }], sdk: older }]]);
  await page.waitForFunction(() => document.querySelector('.rb-ps-combo').textContent.includes('OpenJDK 21'));
  assert.equal(await view.button('Apply').isEnabled(), false);
  // Edit opens the SDK itself.
  await view.button('Edit').click();
  assert.equal(await page.getByLabel('JDK home path', { exact: true }).inputValue(), jdk);
});

test('Project: another level reaches a module that has the one of .idea/misc.xml', { skip }, async t => {
  // The window beside the module that it changes: what the page sends goes to the real commands behind it.
  const fixture = require('./java-workbench-fixture'), { registerJavaWorkbench } = require('../src/java/workbench'), COMPLIANCE = 'org.eclipse.jdt.core.compiler.compliance';
  const f = fixture.fixture(t), s = fixture.fakeVscode(f), engine = s.java.requestWorkspaceCommand; let level = '25';
  fs.rmSync(path.join(f.root, 'pom.xml')); fs.mkdirSync(path.join(f.root, '.idea')); fs.writeFileSync(path.join(f.root, '.idea', 'misc.xml'), '<project version="4">\n  <component name="ProjectRootManager" version="2" languageLevel="JDK_17" />\n</project>\n');
  s.java.projectSdks = { list: () => [{ name: '20', detail: 'OpenJDK 20', path: 'C:\\jdks\\jdk-20', major: 20 }], current: () => 'C:\\jdks\\jdk-20', chosenVersion: () => undefined };
  s.java.requestWorkspaceCommand = async (name, args, token) => { if (name === 'java.project.updateSettings') { level = args[1][COMPLIANCE]; return null; } const answer = await engine(name, args, token); return name === 'java.project.getSettings' ? { ...answer, [COMPLIANCE]: level } : answer; };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner }); t.after(() => api.dispose());
  const run = (name, value) => s.commands.get('rocketbrain.java.projectStructure.' + name)(value), given = await run('open'), view = await open(t, { change: () => given }), shown = () => view.combo('Language level').innerText();
  assert.match(await shown(), /^17 - /); await view.category('Modules'); assert.equal(await shown(), 'Project default');
  await view.category('Project'); await view.combo('Language level').click(); await view.choose('21 - '); await view.button('Apply').click();
  const [[, wanted]] = await view.calls('save'); assert.equal((await run('save', wanted)).status, 'applied'); assert.equal(level, '21'); assert.equal((await run('open')).languageLevel, '21');
});

test('a JDK from disk or a download joins the list and is used at once; nothing is kept before Apply', { skip }, async t => {
  const view = await open(t), { page } = view;
  await page.evaluate(() => { answer.pickSdk = { name: '25', detail: 'Temurin 25', path: 'C:\\jdks\\jdk-25', major: 25 }; answer.downloadSdk = { name: '24', detail: 'Temurin 24', path: 'C:\\jdks\\jdk-24', major: 24 }; });
  await view.combo('SDK').click(); await view.choose('Add JDK from disk…');
  await page.waitForFunction(() => document.querySelector('.rb-ps-combo').textContent.includes('Temurin 25'));
  await view.category('SDKs');
  assert.deepEqual(await view.rows(), ['17', '21', '25']);
  await view.button('Add New SDK').click();
  assert.deepEqual(await view.popup(), ['Download JDK…', 'Add JDK from disk…']);
  await view.choose('Download JDK…');
  await page.waitForFunction(() => calls.some(call => call[0] === 'ask download'));
  assert.deepEqual(await view.calls('downloadSdk'), [], 'Cancel in the download dialog downloads nothing');
  await page.evaluate(() => { window.accept = true; });
  await view.button('Add New SDK').click(); await view.choose('Download JDK…');
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-row').length === 4);
  await view.pick('17'); await view.button('Remove SDK').click();
  assert.deepEqual(await view.rows(), ['21', '25', '24']);
  await page.waitForFunction(() => document.querySelector('.rb-ps-sdk-row')?.textContent === 'C:\\jdks\\jdk-21!\\java.base');
  await view.tab('Sourcepath');
  assert.deepEqual(await page.locator('.rb-ps-sdk-row').allInnerTexts(), ['C:\\jdks\\jdk-21\\lib\\src.zip!\\java.base']);
  assert.deepEqual(await view.calls('save'), []);
  await view.button('OK').click();
  await page.waitForFunction(() => !document.querySelector('.rb-ps-main'));
  assert.deepEqual((await view.calls('save'))[0][1], { modules: [{ uri: 'file:///one', revision: 'one-1', add: [], remove: [], level: '25' }], sdk: 'C:\\jdks\\jdk-25', sdks: { added: ['C:\\jdks\\jdk-25', 'C:\\jdks\\jdk-24'], removed: [older] } });
});

test('Modules > Sources: folders are marked and unmarked as Sources; a Maven module only shows what its build file says', { skip }, async t => {
  const view = await open(t, { start: { section: 'modules' } }), { page } = view;
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-folder').length === 5);
  assert.deepEqual(await page.locator('.rb-ps-folder').allInnerTexts(), [root, 'build', 'more', 'src', 'test']);
  assert.deepEqual(await page.locator('.rb-ps-root-group').allInnerTexts(), ['Source Folders', 'Test Source Folders', 'Excluded Folders']);
  const marks = () => page.locator('.rb-ps-mark').evaluateAll(items => items.map(item => `${item.textContent}${item.disabled ? '' : ' live'}${item.getAttribute('aria-pressed') === 'true' ? ' on' : ''}`));
  const folder = name => page.locator('.rb-ps-folder').filter({ hasText: new RegExp(`^${name}$`) }).dispatchEvent('mousedown');
  assert.deepEqual(await marks(), ['Sources', 'Tests', 'Resources', 'Test Resources', 'Excluded']);
  await folder('test');
  assert.deepEqual(await marks(), ['Sources', 'Tests on', 'Resources', 'Test Resources', 'Excluded']);
  await folder('more');
  assert.deepEqual(await marks(), ['Sources live', 'Tests', 'Resources', 'Test Resources', 'Excluded']);
  await page.locator('.rb-ps-mark').first().click();
  assert.deepEqual(await page.locator('.rb-ps-root-folder').allInnerTexts(), ['src', 'more', 'test', 'build']);
  await page.locator('.rb-ps-root-row').first().getByRole('button', { name: 'Unmark Source' }).click();
  // The tree works from the keyboard: from more to src, and open it.
  await page.locator('.rb-ps-folders').focus();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-folder').length === 6);
  await view.combo('Language level').click();
  assert.deepEqual((await view.popup()).slice(0, 2), ['Project default', '27 - No new language features']);
  await view.choose('17 - ');
  await view.button('Apply').click();
  assert.deepEqual((await view.calls('save'))[0][1], { modules: [{ uri: 'file:///one', revision: 'one-1', add: [`${root}\\more`], remove: [`${root}\\src`], level: '17' }], ownLevels: { 'file:///one': '17' } });
  // The Spring row unfolds under its module.
  await page.locator('.rb-ps-row .codicon-chevron-right').dispatchEvent('mousedown');
  assert.deepEqual(await view.rows(), ['demo', 'web', 'Spring']);
  await view.pick('web');
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-folder').length === 2);
  assert.equal(await view.combo('Language level').isEnabled(), false);
  assert.match(await view.combo('Language level').innerText(), /^17 - /);
  await folder('src');
  assert.deepEqual(await marks(), ['Sources on', 'Tests', 'Resources', 'Test Resources', 'Excluded']);
});

test('Modules > Sources: the roots a module file names are listed by kind, with the tips of IntelliJ IDEA 2026.3', { skip }, async t => {
  const view = await open(t, { start: { section: 'modules' }, change: value => { value.projects[0].sourceRoots.push(source('resources', 'resource'), source('fixtures', 'testResource')); return value; } }), { page } = view;
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-root-group').length === 5);
  assert.deepEqual(await page.locator('.rb-ps-root-group').allInnerTexts(), ['Source Folders', 'Test Source Folders', 'Resource Folders', 'Test Resource Folders', 'Excluded Folders']);
  const tips = await page.locator('.rb-ps-roots [aria-label], .rb-ps-roots [title]').evaluateAll(items => items.map(item => item.getAttribute('aria-label') || item.getAttribute('title')));
  assert.deepEqual(tips, ['Remove content entry', 'Edit properties', 'Unmark Source', 'Edit properties', 'Unmark Tests', 'Edit properties', 'Unmark Resource', 'Edit properties', 'Unmark Test Resource', 'Remove']);
});

test('Open Module Settings starts on the Sources tab of the module it names', { skip }, async t => {
  const view = await open(t, { start: { section: 'modules', module: 'file:///two' } }), { page } = view;
  await page.waitForFunction(() => document.querySelector('.rb-ps-name input')?.value === 'web');
  assert.equal(await page.getByRole('tab', { name: 'Sources', exact: true }).getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('.rb-ps-category[aria-selected="true"]').innerText(), 'Modules');
});

test('Modules: Paths and Dependencies show the module, and + offers the module kinds', { skip }, async t => {
  const view = await open(t, { start: { section: 'modules' } }), { page } = view;
  await view.tab('Dependencies');
  assert.deepEqual((await page.locator('.rb-ps-dependency').allInnerTexts()).map(row => row.replace(/\s+/g, ' ').trim()), ['Export Scope', '21 (Oracle OpenJDK 21)', '<Module source>', 'tools Compile', 'checks Test', 'web Compile']);
  await view.button('Add', page.locator('.rb-ps-dependency-box')).click();
  assert.deepEqual((await view.popup()).map(row => row.replace(/\s+/g, ' ')), ['1 JARs or Directories…', '2 Library…', '3 Module Dependency…']);
  await page.keyboard.press('Escape');
  await view.tab('Paths');
  assert.equal(await page.getByLabel('Inherit project compile output path').isChecked(), true);
  assert.equal(await page.getByLabel('Output path', { exact: true }).inputValue(), `${root}\\bin`);
  await view.button('Add', page.locator('.rb-ps-middle')).click();
  assert.deepEqual(await view.popup(), ['New Module', 'Import Module', 'Groovy', 'Kotlin']);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => calls.some(call => call[0] === 'module'));
  assert.deepEqual(await view.calls('module'), [['module', 'new']]);
  assert.equal(await page.locator('.rb-ps-main').count(), 0);
});

test('Libraries, Facets and Global Libraries list what the projects have', { skip }, async t => {
  const view = await open(t, { start: { section: 'libraries' } }), { page } = view;
  assert.deepEqual(await view.rows(), ['checks', 'tools']);
  assert.deepEqual(await page.locator('.rb-ps-library .rb-ps-folder').allInnerTexts(), ['Classes', `${root}\\lib\\checks.jar`]);
  await view.category('Global Libraries');
  assert.deepEqual(await view.rows(), []);
  assert.match(await page.locator('.rb-ps-details').innerText(), /^Select a library/);
  await view.button('Add').click();
  assert.equal(await page.locator('.rb-ps-popup-title').innerText(), 'New Global Library');
  await page.keyboard.press('Escape');
  await view.category('Facets');
  assert.deepEqual(await view.rows(), ['Spring', 'Spring (web)', 'Detection']);
  await view.pick('Detection');
  assert.equal(await page.getByLabel('Enable framework detection').isChecked(), true);
});

test('Artifacts: JAR from modules, its main class, the layout, and removing one', { skip }, async t => {
  const view = await open(t, { start: { section: 'artifacts' }, change: value => { value.projects[0].artifacts.push(saved); return value; } }), { page } = view;
  const child = page.getByRole('dialog', { name: 'Create JAR from Modules' }), classes = page.getByRole('dialog', { name: 'Select Main Class' });
  assert.deepEqual(await view.rows(), ['old:jar']);
  const layout = () => page.locator('.rb-ps-layout-tree .rb-ps-folder').allInnerTexts().then(rows => rows.map(row => row.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(await layout(), ['<output root>', 'old.jar', "'demo' compile output", "'web' compile output", 'lib', 'tools.jar (D:/work/demo/lib)']);
  await view.button('Add', page.locator('.rb-ps-middle')).click();
  assert.equal(await page.locator('.rb-ps-popup-title').innerText(), 'Add');
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await view.popup(), ['Empty', 'From modules with dependencies…']);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  assert.deepEqual(await child.evaluate(item => [item.offsetWidth, item.offsetHeight]), [495, 365]);
  assert.equal(await view.combo('Module').innerText(), '<All Modules>');
  assert.equal(await child.getByLabel('extract to the target JAR').isChecked(), true);
  const manifest = child.getByLabel('Directory for META-INF/MANIFEST.MF', { exact: true });
  assert.equal(await manifest.isEnabled(), false);
  await child.getByRole('button', { name: 'Browse…' }).first().click();
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-class-row').length === 3);
  await page.keyboard.type('to');
  assert.deepEqual((await classes.locator('.rb-ps-class-row').allInnerTexts()).map(row => row.replace(/\s+/g, ' ').trim()), ['Tool of demo demo']);
  await page.keyboard.press('Enter');
  assert.equal(await child.getByLabel('Main Class', { exact: true }).inputValue(), 'demo.Tool');
  assert.equal(await manifest.inputValue(), root, 'a main class needs a manifest');
  await view.combo('Module').click(); await view.choose('demo');
  await child.getByLabel('Include tests').check();
  await child.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await view.rows(), ['old:jar', 'demo:jar']);
  assert.deepEqual(await layout(), ['demo.jar', "Extracted 'tools.jar/' (D:/work/demo/lib)", "Extracted 'checks.jar/' (D:/work/demo/lib)", "'demo' compile output", "'demo' test compile output", "'web' compile output", "'web' test compile output"]);
  await page.locator('.rb-ps-layout-tree .rb-ps-folder').first().dispatchEvent('mousedown');
  assert.equal(await page.locator('.rb-ps-manifest').getByLabel('Main Class', { exact: true }).inputValue(), 'demo.Tool');
  await page.getByLabel('Name', { exact: true }).fill('shop');
  await view.pick('old:jar'); await view.button('Remove', page.locator('.rb-ps-middle')).click();
  assert.deepEqual(await view.rows(), ['shop']);
  await view.button('Apply').click();
  const sent = (await view.calls('save'))[0][1];
  assert.deepEqual(sent.removedArtifacts, [{ projectUri: 'file:///one', id: 'a1' }]);
  assert.deepEqual(sent.artifacts, [{ projectUri: 'file:///one', artifactRevision: 'one-a', artifact: { id: '', name: 'shop', jarName: 'demo.jar', moduleUri: 'file:///one', mainClass: 'demo.Tool', libraryMode: 'extract', includeTests: true, manifestDirectory: root, outputDirectory: `${root}\\out\\artifacts\\demo_jar` } }]);
});

test('a refused change stays on screen; an untrusted project changes nothing; a failed start is told', { skip }, async t => {
  const view = await open(t, { start: { section: 'project' } }), { page } = view;
  await page.evaluate(() => { answer.save = () => new Error('The module changed on disk.'); });
  await view.combo('Language level').click(); await view.choose('17 - ');
  await view.button('OK').click();
  await page.waitForFunction(() => calls.some(call => call[0] === 'refuse'));
  assert.deepEqual(await view.calls('refuse'), [['refuse', 'Cannot apply the changes', 'The module changed on disk.']]);
  assert.match(await view.combo('Language level').innerText(), /^17 - /);
  assert.equal(await view.button('Apply').isEnabled(), true);
  const locked = await open(t, { start: { section: 'project' }, change: value => ({ ...value, restricted: true, problem: 'Trust the project first.' }) });
  assert.equal(await locked.combo('SDK').isEnabled(), false);
  await locked.category('Problems');
  assert.equal(await locked.page.locator('.rb-ps-details').innerText(), 'Trust the project first.');
  const failed = await open(t, { change: () => ({}) });
  assert.match(await failed.page.locator('.rb-ps-details').innerText(), /could not be read/);
  await failed.button('OK').click();
  assert.equal(await failed.page.locator('.rb-ps-main').count(), 0);
});

test('Build Artifact: the actions of the only artifact are open; Edit… opens it in Project Structure', { skip }, async t => {
  const view = await open(t, { popup: true, change: value => { value.projects[0].artifacts.push(saved); return value; } }), { page } = view;
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-popup').length === 2);
  assert.deepEqual(await page.locator('.rb-ps-popup-title').allInnerTexts(), ['Build Artifact', 'Action']);
  assert.deepEqual(await view.popup(), ['Build', 'Rebuild', 'Clean', 'Edit…']);
  await page.evaluate(() => { answer.buildArtifact = request => request.action === 'clean' ? { status: 'cleaned' } : { file: 'd:\\work\\demo\\out\\old.jar' }; });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => calls.some(call => call[0] === 'report'));
  assert.deepEqual(await view.calls('buildArtifact'), [['buildArtifact', { projectUri: 'file:///one', artifactId: 'a1', action: 'build' }]]);
  assert.deepEqual(await view.calls('report'), [['report', 'Built D:\\work\\demo\\out\\old.jar']]);
  await page.evaluate(() => { void made.showBuildArtifacts(host, actions, () => undefined); });
  await page.waitForFunction(() => document.querySelectorAll('.rb-ps-popup').length === 2);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.rb-ps-row'));
  assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), 'old:jar');
  // Without an artifact there is nothing to build: the dialog opens where one is made.
  const none = await open(t, { popup: true });
  await none.page.waitForFunction(() => document.querySelector('.rb-ps-category[aria-selected=true]')?.textContent === 'Artifacts');
});

test('File > Project Structure… with its keys, and Build > Build Artifacts…, open the dialog in the workbench', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.projectStructure.open': model } });
  const menu = workbench.menus.find(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.desktop.projectStructureDialog');
  assert.equal(menu?.item.command?.title, 'Project Structure…');
  const key = require('../package.json').contributes.keybindings.find(binding => binding.command === 'rocketbrain.desktop.projectStructureDialog');
  assert.equal(key.key, 'ctrl+alt+shift+s');
  assert.match(key.when, /workspaceMode == intellij/);
  assert.ok(workbench.menus.some(row => row.item.command?.id === 'rocketbrain.desktop.buildArtifactsDialog'));
  await workbench.commands.executeCommand(menu.item.command.id);
  await new Promise(setImmediate);
  const all = element => element.children.flatMap(child => [child, ...all(child)]);
  const dialogs = () => all(workbench.root).filter(element => String(element.className).includes('rb-ps-main'));
  assert.equal(dialogs().length, 1);
  all(dialogs()[0]).find(element => element.tag === 'button' && element.textContent === 'Cancel').click();
  assert.equal(dialogs().length, 0);
});
