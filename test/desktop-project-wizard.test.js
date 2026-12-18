'use strict';

// New Project and New Module in the workbench (desktop/workbench/rocketbrainProjectWizard.ts), on a test page. The extension is stood
// in for by the answers below; its side is tested in src/java/new-project-vscode.test.js and test/new-module-vscode.test.js.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { findBundle, openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
const load = async () => { const made = { exports: {} }; Function('module', 'exports', await findBundle({ format: 'cjs', platform: 'node' }))(made, made.exports); return made.exports; };
const wait = async (read, want) => { let seen; for (let turn = 0; turn < 150; turn++) { seen = await read(); try { assert.deepEqual(seen, want); return; } catch { await new Promise(done => setTimeout(done, 20)); } } assert.deepEqual(seen, want); };

const jdks = [{ name: '20', detail: 'Oracle OpenJDK 20.0.2', path: 'D:\\jdks\\openjdk-20', release: 20 }, { name: '11', detail: 'Eclipse Temurin 11.0.30', path: 'D:\\jdks\\temurin-11', release: 11 }];
const facts = (more = {}) => ({ jdks, groovy: [['6.0.1', 17], ['5.1.4', 11], ['4.0.33', 8]], gradle: [['9.9.4', 17], ['8.14.9', 8]], buildSystem: 'maven', gradleDsl: 'kotlin', groupId: 'org.example',
  addSampleCode: true, createGitRepository: false, parent: 'D:\\work\\projects', templates: [{ id: 't1', name: 'Shop base', description: 'Made from the shop project.' }], ...more });
const spring = { endpoint: 'https://start.example.invalid/', bootVersion: '4.1.0', defaults: { type: 'maven-project', javaVersion: '21', language: 'java', packaging: 'jar', configurationFileFormat: 'properties', groupId: 'com.example', description: 'Shop', version: '0.0.1-SNAPSHOT' },
  types: [{ id: 'gradle-project', name: 'Gradle - Groovy' }, { id: 'gradle-project-kotlin', name: 'Gradle - Kotlin' }, { id: 'maven-project', name: 'Maven' }], bootVersions: [{ id: '4.1.0', name: '4.1.0' }, { id: '4.0.6', name: '4.0.6' }],
  javaVersions: [{ id: '25', name: '25' }, { id: '21', name: '21' }, { id: '17', name: '17' }], languages: [{ id: 'java', name: 'Java' }, { id: 'kotlin', name: 'Kotlin' }, { id: 'groovy', name: 'Groovy' }],
  packaging: [{ id: 'jar', name: 'Jar' }, { id: 'war', name: 'War' }], configurationFormats: [{ id: 'properties', name: 'Properties' }, { id: 'yaml', name: 'YAML' }],
  dependencies: [{ id: 'web', name: 'Spring Web', description: 'Serves pages and calls over HTTP.', group: 'Web' }, { id: 'jpa', name: 'Spring Data JPA', description: 'Keeps objects in a database.', group: 'SQL' }, { id: 'h2', name: 'H2 Database', description: 'A database in memory.', group: 'SQL' }] };

test('the place below Location, and what is wrong with a name', async () => {
  const { wizardPlace, wizardNameProblem, wizardVersionsFor } = await load();
  assert.equal(wizardPlace('D:\\work\\projects', 'untitled'), 'D:\\work\\projects\\untitled');
  assert.equal(wizardPlace('D:\\Workspace\\Rocketbrain\\_local\\qa-0165-claude\\orig-idea\\projects', 'untitled'), 'D:\\Workspace…\\orig-idea\\projects\\untitled');
  assert.equal(wizardPlace('/work/IdeaProjects/', 'shop'), '/work/IdeaProjects/shop');
  assert.deepEqual(['', 'a?b', 'a b', 'shop.'].map(name => wizardNameProblem(name, 'maven', false)), ['Field must be set', "The name can't be the name of a folder", undefined, "The name can't be the name of a folder"]);
  assert.equal(wizardNameProblem('a+b', 'maven', false), "Only Latin characters, digits, '_', '-' and '.' are allowed here");
  assert.equal(wizardNameProblem('a+b', 'intellij', false), undefined);
  assert.deepEqual([wizardVersionsFor([['6.0.1', 17], ['5.1.4', 11]], 11), wizardVersionsFor([['6.0.1', 17], ['5.1.4', 11]], 21)], [['5.1.4'], ['6.0.1', '5.1.4']]);
});

async function withWizard(module, more, work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    await openFind(page, { files: { 'notes.txt': '' }, width: 1400, height: 850 });
    await page.evaluate(([module, facts]) => {
      const root = document.querySelector('.monaco-workbench'); window.asked = []; window.answers = {};
      const host = { root, closeDialog: undefined, menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined, focusBack: previous => previous?.focus(), downloadJdk: async () => undefined,
        run: async (command, ...args) => { window.asked.push([command, ...args]); const answer = window.answers[command]; return typeof answer === 'function' ? answer(...args) : answer; } };
      window.result = undefined; finding.showProjectWizard(host, facts, module).then(value => { window.result = value ?? null; });
    }, [module, facts(more)]);
    const wizard = page.locator('.rb-pw-window');
    await work({
      page, wizard,
      rows: () => page.$$eval('.rb-pw-list > *', list => list.map(row => `${row.classList.contains('rb-pw-caption') ? '# ' : ''}${row.textContent}${row.classList.contains('rb-pw-off') ? ' (off)' : ''}${row.classList.contains('rb-pw-chosen') ? ' *' : ''}`)),
      lines: () => page.$$eval('.rb-pw-page > *', list => list.map(row => [...row.querySelectorAll('.rb-pw-label, input, button, .rb-pw-hint, .rb-dialog-choice-label, .rb-pw-about'), ...row.matches('.rb-pw-hint, .rb-pw-about') ? [row] : []]
        .filter(item => !item.closest('[hidden]')).map(item => item.matches('input[type=text]') ? `[${item.value}]${item.disabled ? ' (off)' : ''}${item.classList.contains('rb-pw-wrong') ? ' (wrong)' : ''}${item.classList.contains('rb-pw-doubt') ? ' (doubt)' : ''}`
          : item.matches('input[type=checkbox]') ? (item.checked ? '[x]' : '[ ]') : item.matches('.rb-pw-seg-button') ? `${item.textContent}${item.classList.contains('rb-pw-seg-on') ? '*' : ''}${item.disabled ? ' (off)' : ''}` : item.matches('button') ? `<${item.textContent.trim()}>` : item.textContent.trim())
        .filter(Boolean).join(' '))),
      pop: () => page.$$eval('.rb-pw-pop > *', list => list.map(row => `${row.classList.contains('rb-pw-pop-caption') ? '# ' : ''}${row.textContent}${row.classList.contains('rb-pw-pop-chosen') ? ' *' : ''}`.trim() || '-')),
      tip: () => page.$eval('.rb-pw-tip', tip => tip.hidden ? '' : `${tip.textContent}${tip.classList.contains('rb-pw-tip-warning') ? ' (warning)' : ''}`),
      asked: () => page.evaluate(() => JSON.parse(JSON.stringify(window.asked.splice(0)))),
      // A function is sent as its text, so it must not use names from here.
      answer: (command, value) => page.evaluate(([command, value, code]) => { window.answers[command] = code ? Function(`return ${code}`)() : value; }, [command, typeof value === 'function' ? null : value, typeof value === 'function' ? String(value) : '']),
      shot: name => process.env.RB_PD_SHOTS ? wizard.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }) : undefined,
    });
    assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}

test('New Project lists the kinds and opens on the page of Java, with the name chosen', browser, () => withWizard(false, {}, async ({ page, wizard, rows, lines, shot }) => {
  assert.deepEqual(await rows(), ['# New Project', 'Java *', 'Kotlin', 'Groovy', 'Empty Project', '# Generators', 'Maven Archetype (off)', 'Spring Boot', 'JavaFX (off)', 'Quarkus (off)', 'Micronaut (off)', 'Jakarta EE (off)',
    'Ktor (off)', 'HTML (off)', 'React (off)', 'Express (off)', 'Angular CLI (off)', 'Vue.js (off)', 'Vite (off)', 'Nuxt (off)', '# Templates', 'Shop base']);
  assert.deepEqual(await lines(), ['Name: [untitled]', 'Location: [D:\\work\\projects] <>', 'Project will be created in: D:\\work\\projects\\untitled', '[ ] Create Git repository', 'Build system: IntelliJ Maven* Gradle',
    'JDK: <20Oracle OpenJDK 20.0.2>', '[x] Add sample code', '<Advanced Settings>']);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.getAttribute('aria-label'), document.activeElement.selectionStart, document.activeElement.selectionEnd]), ['Name:', 0, 8]);
  const box = await wizard.boundingBox(); assert.deepEqual([Math.round(box.width), Math.round(box.height)], [784, 709]);
  assert.deepEqual(await page.$$eval('.rb-pw-window > .rb-dialog-actions > button:not([hidden])', list => list.map(button => button.textContent)), ['?', 'Create', 'Cancel']);
  await shot('new-project');
}));

test('the search leaves the matching kinds, and each kind has its own page', browser, () => withWizard(false, {}, async ({ page, rows, lines, pop }) => {
  await page.locator('.rb-pw-search input').fill('gr');
  assert.deepEqual(await rows(), ['Groovy *']);
  assert.deepEqual(await lines(), ['Name: [untitled]', 'Location: [D:\\work\\projects] <>', 'Project will be created in: D:\\work\\projects\\untitled', '[ ] Create Git repository', 'Build system: IntelliJ (off) Maven* Gradle',
    'JDK: <20Oracle OpenJDK 20.0.2>', 'Groovy SDK: <6.0.1>', '[x] Add sample code', '<Advanced Settings>']);
  await page.locator('.rb-pw-search input').fill('');
  await page.locator('.rb-pw-row', { hasText: 'Java' }).first().dispatchEvent('mousedown');
  await page.getByRole('radio', { name: 'Gradle' }).click();
  await page.getByRole('button', { name: 'Advanced Settings' }).click();
  assert.deepEqual((await lines()).slice(4), ['Build system: IntelliJ Maven Gradle*', 'JDK: <20Oracle OpenJDK 20.0.2>', 'Gradle DSL: Kotlin* Groovy', '[x] Add sample code',
    '<Advanced Settings> Gradle distribution: <Wrapper> Gradle version: <9.9.4> [x] Auto-select [x] Use these settings for future projects GroupId: [org.example] ArtifactId: [untitled]']);
  assert.equal(await page.getByRole('button', { name: 'Gradle version:' }).isDisabled(), true);
  // An older JDK leaves the versions that run on it.
  await page.getByRole('button', { name: 'JDK:' }).click();
  assert.deepEqual(await pop(), ['# Registered JDKs', '20Oracle OpenJDK 20.0.2 *', '11Eclipse Temurin 11.0.30', '-', 'Download JDK…', 'Add JDK from Disk…']);
  const [combo, list] = await Promise.all([page.getByRole('button', { name: 'JDK:' }).boundingBox(), page.locator('.rb-pw-pop').boundingBox()]);
  assert.deepEqual([Math.round(list.x - combo.x), Math.round(list.y - combo.y - combo.height)], [0, 2], 'the list opens under the field');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  assert.match((await lines()).at(-1), /Gradle version: <8\.14\.9>/u);
  await page.locator('.rb-pw-row', { hasText: 'Empty Project' }).dispatchEvent('mousedown');
  assert.deepEqual(await lines(), ['A project with no build system and no source folders.', 'Name: [untitled]', 'Location: [D:\\work\\projects] <>', 'Project will be created in: D:\\work\\projects\\untitled', '[ ] Create Git repository']);
  await page.locator('.rb-pw-row', { hasText: 'Kotlin' }).dispatchEvent('mousedown');
  assert.ok((await lines()).includes('[x] Use compact project structure'));
  await page.locator('.rb-pw-row', { hasText: 'Maven Archetype' }).dispatchEvent('mousedown');
  assert.deepEqual(await rows().then(list => list.filter(row => row.endsWith('*'))), ['Kotlin *'], 'a dimmed kind is not chosen');
}));

test('a wrong field gets a red tip and Create waits; a folder with files only a yellow one', browser, () => withWizard(false, {}, async ({ page, lines, tip, asked, answer, shot }) => {
  const name = page.getByRole('textbox', { name: 'Name:', exact: true });
  await answer('rocketbrain.java.newProject.look', place => place.endsWith('\\shop') ? 'full' : 'missing');
  await name.fill('');
  assert.equal((await lines())[0], 'Name: [] (wrong)'); assert.equal(await tip(), 'Field must be set');
  await asked();
  await page.getByRole('button', { name: 'Create' }).click();
  assert.deepEqual((await asked()).filter(([command]) => command.endsWith('.create')), []);
  await name.fill('a+b'); assert.equal(await tip(), "Only Latin characters, digits, '_', '-' and '.' are allowed here");
  await name.fill('shop');
  await wait(tip, 'Directory shop is not empty in this location (warning)');
  assert.equal((await lines())[0], 'Name: [shop] (doubt)');
  await shot('new-project-tip');
}));

test('Create hands the choices to the extension and closes with what it made', browser, () => withWizard(false, {}, async ({ page, asked, answer }) => {
  await answer('rocketbrain.java.newProject.create', () => ({ status: 'created', location: 'D:\\work\\projects\\shop' }));
  await page.getByRole('textbox', { name: 'Name:', exact: true }).fill('shop');
  await page.getByRole('checkbox', { name: 'Create Git repository' }).check();
  await page.getByRole('button', { name: 'Create' }).click();
  await wait(() => page.evaluate(() => window.result?.made ?? null), { status: 'created', location: 'D:\\work\\projects\\shop' });
  const create = (await asked()).find(([command]) => command === 'rocketbrain.java.newProject.create');
  assert.deepEqual(create[1], { kind: 'java', name: 'shop', parent: 'D:\\work\\projects', createGitRepository: true, buildSystem: 'maven', jdkHome: 'D:\\jdks\\openjdk-20', sdk: '20', groupId: 'org.example', artifactId: 'shop', addSampleCode: true, compact: true });
  assert.equal(await page.locator('.rb-pw-window').count(), 0);
}));

test('a failed Create keeps the window with the reason', browser, () => withWizard(false, {}, async ({ page, answer }) => {
  await answer('rocketbrain.java.newProject.create', () => ({ status: 'failed', message: 'The disk is full.' }));
  await page.getByRole('button', { name: 'Create' }).click();
  await wait(() => page.$eval('.rb-pw-window .rb-gitd-error', line => line.hidden ? '' : line.textContent), 'The disk is full.');
  assert.equal(await page.evaluate(() => window.result), undefined);
}));

test('New Module starts with the project JDK and puts the module under a parent', browser, () => withWizard(true, { root: 'D:\\work\\shop', parent: 'D:\\work\\shop', under: 'D:\\work\\shop', projectJdk: 'D:\\jdks\\openjdk-20',
  parents: [{ id: 'D:\\work\\shop', tool: 'maven', name: 'shop' }], templates: undefined }, async ({ page, rows, lines, pop, asked, answer, shot }) => {
  assert.deepEqual(await rows(), ['# New Module', 'Java *', 'Kotlin', 'Groovy', '# Generators', 'Maven Archetype (off)', 'Spring Boot', 'JavaFX (off)', 'Quarkus (off)', 'Micronaut (off)', 'Jakarta EE (off)', 'Ktor (off)', 'HTML (off)',
    'React (off)', 'Express (off)', 'Angular CLI (off)', 'Vue.js (off)', 'Vite (off)', 'Nuxt (off)']);
  const place = page.getByRole('textbox', { name: 'Location:' }); await place.fill('D:\\a-rather-long-folder-name\\that-does-not-fit\\into-the-field-of-the-window\\shop'); await place.blur();
  assert.ok(await place.evaluate(input => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    .then(() => input.scrollLeft > 0 && input.scrollLeft + input.clientWidth >= input.scrollWidth - 1)), 'a long place shows its end');
  await place.fill('D:\\work\\shop');
  await page.getByRole('button', { name: 'Advanced Settings' }).click();
  assert.deepEqual(await lines(), ['Name: [untitled]', 'Location: [D:\\work\\shop] <>', 'Module will be created in: D:\\work\\shop\\untitled', 'Build system: IntelliJ Maven* Gradle', 'JDK: <Project JDK20>', '[x] Add sample code',
    '<Advanced Settings> Parent: <shop> GroupId: [org.example] ArtifactId: [untitled]']);
  await page.getByRole('button', { name: 'JDK:' }).click();
  assert.deepEqual(await pop(), ['Project JDK20 *', '# Registered JDKs', '20Oracle OpenJDK 20.0.2', '11Eclipse Temurin 11.0.30', '-', 'Download JDK…', 'Add JDK from Disk…']);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-pw-window').count(), 1, 'Escape closes the list, not the window');
  await shot('new-module');
  await page.getByRole('radio', { name: 'IntelliJ' }).click();
  assert.deepEqual((await lines()).slice(-2), ['[x] Add sample code', '<Advanced Settings> Module name: [untitled] Content root: [D:\\work\\shop\\untitled] <> Module file location: [D:\\work\\shop\\untitled] <>']);
  await page.getByRole('textbox', { name: 'Name:', exact: true }).fill('tools');
  assert.deepEqual((await lines()).at(-1), '<Advanced Settings> Module name: [tools] Content root: [D:\\work\\shop\\tools] <> Module file location: [D:\\work\\shop\\tools] <>', 'the fields follow the name');
  await page.getByRole('radio', { name: 'Maven' }).click();
  await page.getByRole('button', { name: 'Parent:' }).click(); await page.locator('.rb-pw-pop-row', { hasText: '<None>' }).dispatchEvent('mousedown');
  await answer('rocketbrain.java.newModule.create', () => ({ status: 'created', location: 'D:\\work\\shop\\core' }));
  await page.getByRole('textbox', { name: 'Name:', exact: true }).fill('core'); await asked();
  const [group, groupField] = await Promise.all([page.locator('.rb-pw-advanced-rows .rb-pw-label', { hasText: 'GroupId:' }).boundingBox(), page.getByRole('textbox', { name: 'GroupId:' }).boundingBox()]);
  assert.ok(groupField.x - group.x > 60 && groupField.x - group.x < 100, `the field stands right after its name and question mark (${groupField.x - group.x})`);
  assert.equal(await page.locator('.rb-pw-advanced-rows .rb-pw-label', { hasText: 'GroupId:' }).locator('.rb-pw-help').count(), 1);
  assert.match((await lines()).at(-1), /ArtifactId: \[core\]$/u);
  await page.getByRole('button', { name: 'Create' }).click();
  await wait(() => page.evaluate(() => window.result?.made?.status ?? null), 'created');
  const [, request] = (await asked()).find(([command]) => command === 'rocketbrain.java.newModule.create');
  assert.deepEqual(request, { kind: 'java', name: 'core', parent: 'D:\\work\\shop', createGitRepository: false, buildSystem: 'maven', jdkHome: 'D:\\jdks\\openjdk-20', sdk: '20', groupId: 'org.example', artifactId: 'core', addSampleCode: true, compact: true, ownSdk: false });
}));

test('Spring Boot asks the service only when its page opens, then has a second page of dependencies', browser, () => withWizard(false, { endpoint: 'https://start.example.invalid/' }, async ({ page, lines, asked, answer, shot }) => {
  assert.deepEqual((await asked()).filter(([command]) => command.endsWith('.spring')), []);
  await answer('rocketbrain.java.newProject.spring', { metadata: spring });
  await page.locator('.rb-pw-row', { hasText: 'Spring Boot' }).dispatchEvent('mousedown');
  await wait(async () => (await lines()).length, 14);
  assert.deepEqual(await lines(), ['Server URL: <start.example.invalid> <>', 'Name: [untitled]', 'Location: [D:\\work\\projects] <>', 'Project will be created in: D:\\work\\projects\\untitled', '[ ] Create Git repository',
    'Language: Java* Kotlin Groovy', 'Type: Gradle - Groovy Gradle - Kotlin Maven*', 'Group: [com.example]', 'Artifact: [untitled]', 'Package name: [com.example.untitled]', 'JDK: <20Oracle OpenJDK 20.0.2>', 'Java: <21>', 'Packaging: Jar* War',
    'Configuration: Properties* YAML']);
  assert.deepEqual((await asked()).filter(([command]) => command.endsWith('.spring')), [['rocketbrain.java.newProject.spring', { endpoint: 'https://start.example.invalid/' }]]);
  assert.equal(await page.getByRole('button', { name: 'Next' }).count(), 1);
  await page.getByRole('textbox', { name: 'Name:', exact: true }).fill('shop');
  assert.deepEqual([await page.getByRole('textbox', { name: 'Artifact:' }).inputValue(), await page.getByRole('textbox', { name: 'Package name:' }).inputValue()], ['shop', 'com.example.shop']);
  await page.getByRole('button', { name: 'Next' }).click();
  assert.equal(await page.locator('.rb-pw-side').isHidden(), true);
  assert.deepEqual(await page.$$eval('.rb-pw-window > .rb-dialog-actions > button:not([hidden])', list => list.map(button => button.textContent)), ['?', 'Previous', 'Create', 'Cancel']);
  await page.locator('.rb-pw-dep-group', { hasText: 'SQL' }).click();
  await page.getByRole('treeitem', { name: 'H2 Database' }).locator('input').check();
  assert.deepEqual(await page.$$eval('.rb-pw-added', list => list.map(row => row.textContent)), ['H2 Database']);
  assert.equal(await page.$eval('.rb-pw-dep-name', item => item.textContent), 'H2 Database');
  await shot('spring-dependencies');
  await answer('rocketbrain.java.newProject.create', () => ({ status: 'created', location: 'D:\\work\\projects\\shop' }));
  await page.getByRole('button', { name: 'Create' }).click();
  await wait(() => page.evaluate(() => window.result?.made?.status ?? null), 'created');
  const [, request] = (await asked()).find(([command]) => command === 'rocketbrain.java.newProject.create');
  assert.deepEqual(request.selection, { type: 'maven-project', bootVersion: '4.1.0', javaVersion: '21', language: 'java', packaging: 'jar', configurationFileFormat: 'properties', groupId: 'com.example', artifactId: 'shop', name: 'shop',
    description: 'Shop', packageName: 'com.example.shop', version: '0.0.1-SNAPSHOT', dependencies: ['h2'] });
  assert.equal(request.kind, 'spring');
}));
