'use strict';

// Run | Edit Configurations… (desktop/workbench/rocketbrainRunConfigurations.ts): the tree, the forms, Add Run Options, Before launch,
// the dialogs on top and what OK, Apply and Run hand to the Java extension, in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = options => buildSync({ stdin: { contents: "export * from './rocketbrainRunConfigurations';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, ...options }).outputFiles[0].text;
const module_ = { exports: {} };
new Function('module', 'exports', bundle({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { runcEnvText, runcEnvParse, runcRemoteArguments, runcUniqueName, runcOptionGroups, runcStepLabel, runcKinds } = module_.exports;
const runtime = browserRuntime(), skip = runtime.skip;

const root = 'D:\\work\\demo', project = 'file:///D:/work/demo';
const common = { allowMultiple: false, steps: [{ kind: 'build' }], showSettings: false, activate: true, focus: false, saveOutput: false, outputFile: '', showStdout: false, showStderr: false };
const program = { vmArgs: '', args: '', workingDirectory: root, env: {}, envFiles: [], parentEnv: true, redirect: false, input: '', jre: '', projectUri: project, module: 'demo' };
const application = values => ({ ...common, ...program, mainClass: '', projectName: 'demo', shorten: '', changeClasspath: false, classpath: [], noModulePath: false, ...values });
const model = () => ({
  sessionId: 'session-1', restricted: false, selectedId: 'echo', root,
  configurations: [
    { id: 'echo', type: 'application', name: 'Echo', folder: '', shared: null, values: application({ mainClass: 'demo.Echo' }) },
    { id: 'kilo', type: 'application', name: 'Kilo', folder: '', shared: '.run/Kilo.run.xml', values: application({ mainClass: 'demo.Kilo', vmArgs: '-Xmx1g', allowMultiple: true }) },
    { id: 'app', type: 'application', name: 'App', folder: '', shared: null, temporary: true, values: application({ mainClass: 'demo.App' }) },
    { id: 'package', type: 'maven', name: 'package', folder: '', shared: null, values: { ...common, steps: [], command: 'package', workingDirectory: root, profiles: '', env: {}, parentEnv: true, jre: '', vmArgs: '', properties: [], skipTests: false,
      mavenHome: '', outputLevel: 'info', userSettings: '', localRepository: '', threads: '', multiModule: '', stackTraces: false, updateSnapshots: false, nonRecursive: false, offline: false, checksum: '', failPolicy: '' } }],
  templates: {
    application: application({}), junit: { ...common, projectUri: project, module: 'demo', testKind: 'class', className: '', methodName: '', packageName: '', vmArgs: '-ea', workingDirectory: '$MODULE_WORKING_DIR$', env: {}, parentEnv: true, jre: '' },
    remote: { ...common, steps: [], host: 'localhost', port: '5005', jdk: '9', projectUri: '', module: '' }, compound: { ...common, steps: [], configurations: [] },
    jar: { ...common, ...program, steps: [], jar: '' }, shell: { ...common, steps: [], scriptKind: 'file', script: '', scriptText: '', scriptOptions: '', workingDirectory: root, env: {}, parentEnv: true, interpreter: '', interpreterOptions: '', terminal: true }
  },
  projects: [{ uri: project, name: 'demo', tool: 'maven', jdk: 'C:\\jdks\\jdk-21', root, buildOnly: false }],
  jdks: [{ path: 'C:\\jdks\\jdk-21', version: '21.0.4', name: '21' }]
});

test('the field texts, the remote arguments and the option lists', () => {
  assert.equal(runcEnvText({ A: '1', B: 'x;y' }, ['.env']), '.env;A=1;B=x\\;y');
  assert.deepEqual(runcEnvParse('.env; A=1;B=x\\;y;'), { env: { A: '1', B: 'x;y' }, envFiles: ['.env'] });
  assert.equal(runcRemoteArguments('9', '5005'), '-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:5005');
  assert.equal(runcRemoteArguments('5', '8000'), '-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=8000');
  assert.equal(runcRemoteArguments('1.3', '1'), '-Xnoagent -Djava.compiler=NONE -Xdebug -Xrunjdwp:transport=dt_socket,server=y,suspend=n,address=1');
  assert.equal(runcUniqueName('Unnamed', ['Unnamed', 'Unnamed (1)']), 'Unnamed (2)');
  assert.equal(runcStepLabel({ kind: 'configuration', id: 'x' }, () => "Application 'Echo'"), "Run 'Application 'Echo''");
  assert.equal(runcKinds.length, 26);
  assert.deepEqual(runcKinds.filter(kind => kind.live).map(kind => kind.id), ['application', 'compound', 'gradle', 'http', 'jar', 'junit', 'maven', 'npm', 'remote', 'shell', 'spring-boot', 'testng']);
  assert.deepEqual(runcOptionGroups('application').map(([name, rows]) => [name, rows.length]), [['Operating System', 3], ['Java', 8], ['Logs', 4], ['Code Coverage', 2], ['Before Launch', 4]]);
  assert.deepEqual(runcOptionGroups('spring-boot').map(([name, rows]) => [name, rows.length]), [['Spring', 6], ['Operating System', 3], ['Java', 7], ['Logs', 4], ['Code Coverage', 2], ['Before Launch', 4]]);
  assert.deepEqual(runcOptionGroups('maven').map(([name, rows]) => [name, rows.length]), [['Operating System', 1], ['Maven', 10], ['Java', 6], ['Logs', 4], ['Before Launch', 4]]);
  assert.deepEqual(runcOptionGroups('gradle').at(-1)[1].map(row => row.label).at(-1), 'Add before launch task');
  assert.deepEqual(runcOptionGroups('jar'), []);
});

async function open(t, { change = value => value, options = {}, tools } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 820 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style><button id="before">before</button><div class="monaco-workbench rb-workbench" style="height:800px"></div>`);
  await page.addScriptTag({ content: bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([model, options, tools]) => {
    document.getElementById('before').focus();
    window.calls = []; window.model = model; window.saved = structuredClone(model.configurations); window.picked = 'D:\\work\\demo\\input.txt'; let count = 0;
    const element = (tag, name) => { const item = document.createElement(tag); item.className = name; return item; };
    window.host = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined, element };
    const actions = {
      async execute(command, request) {
        const id = command.endsWith('.open') ? 'open' : request.action;
        calls.push([id, structuredClone(request)]);
        if (id === 'open') return structuredClone(window.model);
        if (id === 'check') return Object.fromEntries(request.rows.filter(row => ['application', 'spring-boot'].includes(row.type) && !row.values.mainClass).map(row => [row.key, 'Choose a main class.']));
        if (id === 'mainClasses') return [{ name: 'demo.App', projectName: 'demo', module: 'demo', projectUri: request.projectUri ?? 'file:///D:/work/demo' }, { name: 'demo.tools.Tool', projectName: 'demo', module: 'demo', projectUri: 'file:///D:/work/demo' }];
        if (id === 'macros') return [{ name: 'PROJECT_DIR', about: 'Folder of the project', preview: 'D:\\work\\demo' }, { name: 'USER_HOME', about: 'Home folder of the user', preview: 'D:\\home\\solo' }];
        if (id === 'requests') return { requests: [{ name: 'list', index: '', method: 'GET', url: '/boxes' }, { name: '#2', index: '2', method: 'POST', url: '/boxes' }, { name: 'run #list', index: '', method: 'run', url: '#list' }], environments: ['local', 'test'] };
        if (id === 'environment') return [{ name: 'PATH', value: 'C:\\bin' }];
        if (id === 'coverageNames') return { classes: ['demo.App', 'demo.Echo'], packages: ['demo', 'demo.tools'] };
        if (id === 'dataSources') return [{ id: 'demo', name: 'Demo', namespace: 'main' }, { id: 'shop', name: 'Shop', namespace: 'shop' }];
        if (id === 'testClasses') return { classes: ['demo.AppTest'], methods: { 'demo.AppTest': ['works'] }, packages: ['demo'] };
        if (id === 'apply') {
          const ids = {};
          for (const row of request.rows) {
            const id = row.id ?? `made-${++count}`; ids[row.key] = id;
            const next = { id, type: row.type, name: row.name, folder: row.folder, shared: row.shared === true ? `.run/${row.name}.run.xml` : row.shared || null, temporary: row.temporary || undefined, values: row.values };
            const at = saved.findIndex(item => item.id === id);
            if (at >= 0) saved[at] = next; else saved.push(next);
          }
          window.saved = saved.filter(item => !request.removed.includes(item.id));
          return { ids, configurations: structuredClone(window.saved) };
        }
        return true;
      },
      pick: async request => { calls.push(['pick', request]); return window.picked; },
      changed: () => calls.push(['changed']),
      fail: message => calls.push(['fail', message]),
      ...tools && { tools: { name: action => tools[action] ?? action, choose: async action => { calls.push(['choose', action]); return window.tool; } } }
    };
    window.done = made.openRunConfigurationsDialog(host, actions, options);
  }, [change(model()), options, tools]);
  await page.waitForFunction(() => document.querySelector('.rb-runc, .rb-runc-templates'));
  await page.waitForTimeout(220);
  const dialog = page.locator('.rb-runc');
  return {
    page, dialog,
    calls: id => page.evaluate(id => calls.filter(call => !id || call[0] === id), id),
    tree: () => page.locator('.rb-runc-node').allInnerTexts(),
    node: name => page.locator('.rb-runc-node').filter({ hasText: new RegExp(`^${name}$`) }).first(),
    field: name => page.locator('.rb-runc-page').getByLabel(name, { exact: true }),
    button: name => page.getByRole('button', { name, exact: true }),
    popup: () => page.locator('.rb-ps-popup').last().locator('.rb-ps-popup-row').allInnerTexts(),
    choose: name => page.locator('.rb-ps-popup').last().locator('.rb-ps-popup-row').filter({ hasText: new RegExp(`^${name.replace(/[()]/g, '\\$&')}`) }).first().click(),
    option: name => page.locator('.rb-runc-options-row').filter({ hasText: name }).first(),
    chips: () => page.locator('.rb-runc-chips .rb-runc-chip-text').allInnerTexts(),
    box: async locator => { const box = await locator.boundingBox(); return [box.x, box.y, box.width, box.height].map(Math.round); }
  };
}

test('the tree, the form of an application and Apply', { skip }, async t => {
  const { page, calls, tree, node, field, button, chips } = await open(t);
  assert.deepEqual(await tree(), ['Application', 'Echo', 'Kilo', 'App', 'Maven']);
  assert.equal(await node('Echo').getAttribute('aria-selected'), 'true');
  assert.match(await page.locator('.rb-runc-temporary').innerText(), /App/);
  assert.equal(await field('Name').inputValue(), 'Echo');
  assert.equal(await field('Main class').inputValue(), 'demo.Echo');
  // The heading Run stands over the fields once VM options or tasks before launch are shown.
  assert.equal(await page.locator('.rb-runc-head-title').count(), 0);
  assert.deepEqual(await chips(), ['Open run/debug tool window when started']);
  assert.equal(await field('VM options').count(), 0);
  // The kind of a configuration is a group in bold; the dialog keeps its size and puts the tree at the left.
  const [x, y, width, height] = await (async () => { const box = await page.locator('.rb-runc').boundingBox(); return [box.x, box.y, box.width, box.height].map(Math.round); })();
  assert.deepEqual([width, height], [816, 700]);
  const tools = await page.locator('.rb-runc-tools .rb-ps-tool').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
  assert.deepEqual(tools, ['Add New Configuration', 'Remove Configuration', 'Copy Configuration', 'Move into New Folder / Create New Folder', 'Sort Configurations']);
  assert.ok(x >= 0 && y >= 0);
  assert.equal(await button('Apply').isDisabled(), true);

  await field('Name').fill('Echo two');
  assert.deepEqual(await tree(), ['Application', 'Echo two', 'Kilo', 'App', 'Maven']);
  assert.equal(await button('Apply').isDisabled(), false);
  await button('Apply').click();
  await page.waitForFunction(() => calls.some(call => call[0] === 'apply'));
  const [[, applied]] = await calls('apply');
  assert.deepEqual(applied.rows.map(row => [row.key, row.id, row.name, row.shared]), [['echo', 'echo', 'Echo two', null]]);
  assert.deepEqual(applied.order, ['echo', 'kilo', 'app', 'package']);
  assert.equal(applied.selected, 'echo');
  assert.equal((await calls('changed')).length, 1);
  assert.equal(await button('Apply').isDisabled(), true);

  // Kilo is kept in a project file and runs more than once.
  await node('Kilo').dispatchEvent('mousedown');
  assert.equal(await page.locator('.rb-runc-top input[type=checkbox]').isChecked(), true);
  assert.deepEqual(await chips(), ['Open run/debug tool window when started', 'Allow multiple instances']);
  assert.equal(await field('VM options').inputValue(), '-Xmx1g');
  assert.equal(await page.locator('.rb-runc-head-title').innerText(), 'Run');
  await page.locator('.rb-runc-chip').filter({ hasText: 'Allow multiple instances' }).getByRole('button').click();
  assert.deepEqual(await chips(), ['Open run/debug tool window when started']);

  // A temporary configuration gets Save Configuration in the toolbar.
  await node('App').dispatchEvent('mousedown');
  assert.equal(await page.locator('.rb-runc-tools').getByRole('button', { name: 'Save Configuration' }).count(), 1);
  await page.locator('.rb-runc-tools').getByRole('button', { name: 'Save Configuration' }).click();
  assert.equal(await page.locator('.rb-runc-temporary').count(), 0);
  await button('OK').click();
  await page.waitForFunction(() => !document.querySelector('.rb-runc'));
  const [, [, second]] = await calls('apply');
  assert.deepEqual(second.rows.map(row => [row.key, row.temporary, row.values.allowMultiple]), [['kilo', false, false], ['app', false, false]]);
  assert.equal((await calls('close')).length, 1);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'before');
});

test('Add New Configuration, Add Run Options, Before launch and the red mark', { skip }, async t => {
  const { page, calls, tree, field, button, popup, choose, option, chips, box } = await open(t);
  await page.locator('.rb-runc-tools').getByRole('button', { name: 'Add New Configuration' }).click();
  const rows = await popup();
  assert.equal(rows.length, 26);
  assert.deepEqual(rows.slice(0, 5), ['Application', 'Attach to Node.js/Chrome', 'Compound', 'Cypress', 'Docker']);
  assert.equal(await page.locator('.rb-ps-popup-title').last().innerText(), 'Add New Configuration');
  await choose('Application');
  assert.deepEqual(await tree(), ['Application', 'Echo', 'Kilo', 'App', 'Unnamed', 'Maven']);
  assert.equal(await field('Name').inputValue(), 'Unnamed');
  await page.waitForTimeout(250);
  // A configuration that cannot run has a red mark in the tree, the field in red and the message under the form.
  assert.equal(await page.locator('.rb-runc-node').filter({ hasText: 'Unnamed' }).locator('.rb-runc-bad').count(), 1);
  // The newer forms show it on the field: a red border and the message as its tip.
  assert.equal(await page.locator('.rb-runc-problem').isHidden(), true);
  assert.equal(await page.locator('.rb-runc-field.rb-runc-wrong').getAttribute('data-hint'), 'Main class');
  assert.equal(await page.locator('.rb-runc-field.rb-runc-wrong').getAttribute('title'), 'Choose a main class.');

  await page.locator('.rb-runc-head .rb-runc-modify-link').click();
  assert.equal(await page.locator('.rb-runc-options-title').innerText(), 'Add Run Options');
  assert.deepEqual(await page.locator('.rb-runc-options-heading').allInnerTexts(), ['Operating System', 'Java', 'Logs', 'Code Coverage', 'Before Launch']);
  assert.equal(await option('Environment variables').getAttribute('aria-checked'), 'true');
  assert.equal(await option('Implicitly declared class').getAttribute('aria-disabled'), 'true');
  await option('Add VM options').click();
  // The list stays open; its last line tells what the chosen option does.
  assert.equal(await option('Add VM options').getAttribute('aria-checked'), 'true');
  assert.equal(await page.locator('.rb-runc-options-about').innerText(), 'Options for the Java virtual machine.');
  await option('Allow multiple instances').click();
  await option('Add before launch task').click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-runc-options').count(), 0);
  assert.equal(await field('VM options').count(), 1);
  assert.deepEqual(await chips(), ['Open run/debug tool window when started', 'Allow multiple instances']);
  assert.deepEqual(await page.locator('.rb-runc-before .rb-runc-chip-text').allInnerTexts(), ['1. Build']);
  // Alt+U turns Allow multiple instances off from the form.
  await field('VM options').focus();
  await page.keyboard.press('Alt+U');
  assert.deepEqual(await chips(), ['Open run/debug tool window when started']);

  // The + of Before launch: Add New Task, then the configuration to run first.
  await page.locator('.rb-runc-before').getByRole('button', { name: 'Add' }).click();
  assert.equal(await page.locator('.rb-ps-popup-title').last().innerText(), 'Add New Task');
  assert.equal((await popup()).length, 13);
  await choose('Run Another Configuration');
  await page.locator('.rb-runc-pick-row').filter({ hasText: 'Echo' }).dispatchEvent('dblclick');
  assert.deepEqual(await page.locator('.rb-runc-before .rb-runc-chip-text').allInnerTexts(), ['1. Build', "2. Run 'Application 'Echo''"]);

  // Choose Main Class fills the class and its module.
  await page.locator('.rb-runc-field[data-key=mainClass]').getByRole('button').click();
  assert.equal(await page.locator('.rb-runc-child .rb-ps-title').innerText(), 'Choose Main Class');
  await page.locator('.rb-runc-pick-search').fill('tool');
  assert.deepEqual(await page.locator('.rb-runc-pick-row').allInnerTexts(), ['Tool\nof demo.tools\ndemo']);
  await page.keyboard.press('Enter');
  assert.equal(await field('Main class').inputValue(), 'demo.tools.Tool');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.rb-runc-problem').isHidden(), true);

  await button('Apply').click();
  await page.waitForFunction(() => calls.some(call => call[0] === 'apply'));
  const [[, applied]] = await calls('apply');
  const [row] = applied.rows;
  assert.equal(row.key, 'new:1'); assert.equal(row.id, undefined); assert.equal(row.name, 'Unnamed');
  assert.equal(row.values.mainClass, 'demo.tools.Tool');
  assert.deepEqual(row.values.steps, [{ kind: 'build' }, { kind: 'configuration', id: 'echo' }]);
  assert.equal(await page.locator('.rb-runc-node[aria-selected=true]').innerText(), 'Unnamed');
  assert.deepEqual(await box(page.locator('.rb-runc-left')), await box(page.locator('.rb-runc-left')));
});

test('Run External tool asks for the tool and shows its group and name', { skip }, async t => {
  const f = await open(t, { tools: { Tool_Mine_Say: 'Mine/Say', Tool_Mine_Two: 'Mine/Two' } }), { page, popup, choose, option, button, calls } = f, before = page.locator('.rb-runc-before'), chips = () => before.locator('.rb-runc-chip-text').allInnerTexts();
  await button('Add New Configuration').click(); await choose('Application'); await button('Modify options').click(); await option('Add before launch task').click(); await page.keyboard.press('Escape');
  const add = async () => { await before.getByRole('button', { name: 'Add' }).click(); assert.ok((await popup()).includes('Run External tool')); await choose('Run External tool'); };
  // Cancel in the window of the tools adds nothing.
  await add(); await page.waitForFunction(() => calls.some(call => call[0] === 'choose')); assert.deepEqual(await chips(), ['1. Build']);
  await page.evaluate(() => { window.tool = 'Tool_Mine_Say'; }); await add(); await page.waitForFunction(() => document.querySelectorAll('.rb-runc-before .rb-runc-chip-text').length === 2); assert.deepEqual(await chips(), ['1. Build', "2. External tool 'Mine/Say'"]);
  await button('Apply').click(); await page.waitForFunction(() => calls.some(call => call[0] === 'apply')); assert.deepEqual((await calls('apply'))[0][1].rows[0].values.steps, [{ kind: 'build' }, { kind: 'external', tool: 'Tool_Mine_Say' }]);
});

test('the environment, macros, folders, the templates and Run', { skip }, async t => {
  const { page, calls, tree, node, field, button, popup, choose } = await open(t);
  // Environment Variables: the variables of the configuration, then those of the system.
  await page.locator('.rb-runc-field[data-key=env]').getByRole('button', { name: 'Edit Environment Variables' }).click();
  assert.equal(await page.locator('.rb-runc-child .rb-ps-title').innerText(), 'Environment Variables');
  assert.equal(await page.locator('.rb-runc-child .rb-runc-list-empty').first().innerText(), 'No variables');
  await page.locator('.rb-runc-child').getByRole('button', { name: 'Add' }).click();
  await page.locator('.rb-runc-child').getByLabel('Name 1').fill('MODE');
  await page.locator('.rb-runc-child').getByLabel('Value 1').fill('fast');
  await page.waitForFunction(() => document.querySelectorAll('.rb-runc-env-table .rb-runc-table-text').length === 1);
  await page.locator('.rb-runc-child').getByRole('button', { name: 'OK' }).click();
  assert.equal(await field('Environment variables').inputValue(), 'MODE=fast');

  // Macros put $NAME$ at the caret.
  await field('Program arguments').fill('--root ');
  await page.locator('.rb-runc-form > .rb-runc-field').filter({ has: page.getByLabel('Program arguments', { exact: true }) }).getByRole('button', { name: 'Insert Macros' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.rb-runc-pick-row').length === 2);
  assert.equal(await page.locator('.rb-runc-macro-preview').innerText(), 'D:\\work\\demo');
  await page.locator('.rb-runc-child').getByRole('button', { name: 'Insert' }).click();
  assert.equal(await field('Program arguments').inputValue(), '--root $PROJECT_DIR$');

  // A new folder stands first and takes the chosen configuration.
  await page.locator('.rb-runc-tools').getByRole('button', { name: 'Move into New Folder / Create New Folder' }).click();
  assert.deepEqual(await tree(), ['Application', 'New Folder', 'Echo', 'Kilo', 'App', 'Maven']);
  assert.equal(await page.locator('.rb-runc-folder-name input').inputValue(), 'New Folder');
  await page.locator('.rb-runc-folder-name input').fill('Tools');
  await page.locator('.rb-runc-folder-name input').press('Tab');
  assert.deepEqual(await tree(), ['Application', 'Tools', 'Echo', 'Kilo', 'App', 'Maven']);
  await node('Application').dispatchEvent('mousedown');
  assert.equal(await page.locator('.rb-runc-empty').innerText(), 'Add new run configuration…\nor select run configuration to edit');
  assert.equal(await page.locator('.rb-runc-tools').getByRole('button', { name: 'Remove Configuration' }).isDisabled(), true);

  // The templates: a new JUnit configuration starts with what was set there.
  await page.locator('.rb-runc-templates-link').click();
  assert.equal(await page.locator('.rb-runc-templates .rb-ps-title').innerText(), 'Run/Debug Configuration Templates');
  await page.locator('.rb-runc-templates .rb-runc-node').filter({ hasText: 'JUnit' }).dispatchEvent('mousedown');
  await page.locator('.rb-runc-templates').getByLabel('VM options', { exact: true }).fill('-ea -Xss2m');
  await page.locator('.rb-runc-templates').getByRole('button', { name: 'OK' }).click();
  await page.waitForFunction(() => !document.querySelector('.rb-runc-templates'));
  const [[, stored]] = await calls('apply');
  assert.deepEqual(stored.rows, []);
  assert.equal(stored.templates.junit.vmArgs, '-ea -Xss2m');
  await page.locator('.rb-runc-tools').getByRole('button', { name: 'Add New Configuration' }).click();
  await choose('JUnit');
  assert.equal(await field('VM options').inputValue(), '-ea -Xss2m');
  assert.equal(await field('Working directory').inputValue(), '$MODULE_WORKING_DIR$');
  await page.getByRole('combobox', { name: 'Test kind' }).click();
  assert.deepEqual(await popup(), ['All in package', 'All in directory', 'Pattern', 'Class', 'Method', 'Category', 'Tags', 'UniqueId']);
  await choose('Method');
  assert.equal(await field('Method').count(), 1);

  // A new configuration folds the other groups.
  assert.deepEqual(await tree(), ['Application', 'JUnit', 'Unnamed', 'Maven']);
  await node('Application').locator('.rb-runc-twisty').dispatchEvent('mousedown');
  assert.deepEqual(await tree(), ['Application', 'Tools', 'Kilo', 'App', 'JUnit', 'Unnamed', 'Maven']);

  // Run applies everything, starts the chosen configuration and closes.
  await node('Kilo').dispatchEvent('mousedown');
  await page.locator('.rb-runc-run-more').click();
  assert.deepEqual(await popup(), ["Debug 'Kilo'\nShift+F9", "Run 'Kilo' with Coverage"]);
  await choose("Debug 'Kilo'");
  await page.waitForFunction(() => !document.querySelector('.rb-runc'));
  const applies = await calls('apply');
  assert.deepEqual(applies.at(-1)[1].rows.map(row => [row.type, row.name, row.folder]), [['application', 'Echo', 'Tools'], ['junit', 'Unnamed', '']]);
  assert.deepEqual(applies.at(-1)[1].rows[0].values.env, { MODE: 'fast' });
  assert.deepEqual((await calls('run')).map(([, request]) => [request.id, request.debug]), [['kilo', true]]);
});

test('New Projects Setup shows the templates alone and keeps them apart from this project', { skip }, async t => {
  const { page, calls } = await open(t, { options: { newProjects: true } }), window_ = page.locator('.rb-runc-new-projects');
  await window_.waitFor(); assert.equal(await page.locator('.rb-dialog-backdrop').count(), 1); assert.equal(await window_.locator('.rb-ps-title').innerText(), 'Run/Debug Configuration Templates for New Projects');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'runc-new-projects.png') });
  assert.deepEqual(await window_.evaluate(item => [item.offsetWidth, item.offsetHeight]), [816, 700]); assert.equal((await calls('open'))[0][1].newProjects, true);
  // Nothing is chosen at first.
  assert.equal(await window_.locator('.rb-runc-form').count(), 0); assert.equal(await window_.locator('.rb-runc-info').count(), 1);
  await window_.locator('.rb-runc-node').filter({ hasText: 'JUnit' }).dispatchEvent('mousedown'); await window_.getByLabel('VM options', { exact: true }).fill('-Xss3m'); assert.equal(await window_.locator('.rb-runc-info').count(), 1);
  await window_.getByRole('button', { name: 'OK' }).click(); await page.waitForFunction(() => !document.querySelector('.rb-runc-templates') && calls.some(([id]) => id === 'close'));
  assert.equal((await calls('newProjectTemplates'))[0][1].templates.junit.vmArgs, '-Xss3m'); assert.deepEqual(await calls('apply'), []); assert.equal(await page.evaluate(() => document.activeElement.id), 'before');
});

test('Show this page opens the form alone as Edit Configuration and runs from it', { skip }, async t => {
  const { page, calls, dialog, box } = await open(t, { options: { selectedId: 'kilo', run: true } });
  assert.equal(await page.locator('.rb-runc-title').innerText(), 'Edit Configuration');
  assert.equal(await dialog.getAttribute('aria-label'), 'Edit Configuration');
  assert.equal(await page.locator('.rb-runc-left').isHidden(), true);
  assert.deepEqual((await box(dialog)).slice(2), [650, 706]);
  assert.deepEqual(await page.locator('.rb-runc-footer > button').allInnerTexts(), ['Run', 'Cancel', 'Apply']);
  assert.equal(await page.locator('.rb-runc-page input[aria-label=Name]').inputValue(), 'Kilo');
  await page.locator('.rb-runc-footer').getByRole('button', { name: 'Run', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.rb-runc'));
  assert.deepEqual((await calls('run')).map(call => call[1]), [{ action: 'run', sessionId: 'session-1', id: 'kilo', debug: false }]);
});

test('Modify Run Configuration… opens the form alone and names the configuration in the title', { skip }, async t => {
  // As in IntelliJ IDEA and DataGrip 2026.3: "Edit Run Configuration: 'Kilo'" with OK, Cancel and Apply (docs/desktop-03500-run-current-sql-file.md).
  const { page, calls, dialog } = await open(t, { options: { selectedId: 'kilo', modify: true } });
  assert.equal(await page.locator('.rb-runc-title').innerText(), "Edit Run Configuration: 'Kilo'");
  assert.equal(await dialog.getAttribute('aria-label'), "Edit Run Configuration: 'Kilo'");
  assert.equal(await page.locator('.rb-runc-left').isHidden(), true);
  assert.deepEqual(await page.locator('.rb-runc-footer > button:not(.rb-ps-help)').allInnerTexts(), ['OK', 'Cancel', 'Apply']);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Name');
  await page.locator('.rb-runc-footer').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.rb-runc'));
  assert.deepEqual([await calls('run'), await calls('apply')], [[], []]);
});

test('Modify Run Configuration… of a test class without a configuration: Create Run Configuration, made only by OK', { skip }, async t => {
  // As IntelliJ IDEA 2026.3 did for a test class: "Create Run Configuration: 'CalcTest'", the JUnit form alone, nothing made on Cancel
  // (docs/desktop-04090-modify-test-configuration.md).
  const create = { type: 'junit', name: 'TillTest', values: { projectUri: project, testKind: 'class', className: 'shop.TillTest' } };
  const first = await open(t, { options: { create } });
  assert.equal(await first.page.locator('.rb-runc-title').innerText(), "Create Run Configuration: 'TillTest'");
  assert.equal(await first.dialog.getAttribute('aria-label'), "Create Run Configuration: 'TillTest'");
  assert.equal(await first.page.locator('.rb-runc-left').isHidden(), true);
  assert.deepEqual(await first.page.locator('.rb-runc-footer > button:not(.rb-ps-help)').allInnerTexts(), ['OK', 'Cancel', 'Apply']);
  assert.equal(await first.page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Name');
  assert.equal(await first.field('Name').inputValue(), 'TillTest');
  await first.page.locator('.rb-runc-footer').getByRole('button', { name: 'Cancel', exact: true }).click();
  await first.page.waitForFunction(() => !document.querySelector('.rb-runc'));
  assert.deepEqual(await first.calls('apply'), []);

  const second = await open(t, { options: { create } });
  await second.page.locator('.rb-runc-footer').getByRole('button', { name: 'OK', exact: true }).click();
  await second.page.waitForFunction(() => !document.querySelector('.rb-runc'));
  const [[, applied]] = await second.calls('apply');
  const made = applied.rows.find(row => row.type === 'junit');
  assert.deepEqual([made.name, made.id, made.values.testKind, made.values.className, made.values.projectUri, made.values.vmArgs], ['TillTest', undefined, 'class', 'shop.TillTest', project, '-ea']);
  assert.deepEqual([applied.rows.length, applied.selected], [1, 'new:create']);
});

test('Code Coverage: the tables of names, and the way to start that was used last', { skip }, async t => {
  const { page, calls, tree, node, option, popup, choose, button } = await open(t, { change: data => { data.covers = true; data.modes = { kilo: 'coverage' }; data.configurations[2].values.coverageInclude = [{ name: 'demo.*', enabled: true }]; return data; } });
  const section = page.locator('.rb-runc-coverage-section'), tables = section.locator('.rb-runc-coverage'), run = page.locator('.rb-runc').getByRole('button', { name: /^(Run|Cover)$/ });
  // One saved without names measures everything and has no section.
  assert.equal(await section.count(), 0); await node('App').dispatchEvent('mousedown'); assert.equal(await tables.count(), 1); assert.match(await section.innerText(), /Code Coverage[\s\S]*Packages and classes to include in coverage data[\s\S]*demo\.\*/u);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'cov-configuration.png') });
  assert.deepEqual(await tables.first().evaluate(item => { const list = item.querySelector('.rb-runc-list'), head = item.querySelector('.rb-runc-section-head'); return [list.offsetHeight, Math.round(list.getBoundingClientRect().top - head.getBoundingClientRect().top) > 10]; }), [139, true]);
  const add = async (kind, name) => { await tables.first().getByRole('button', { name: 'Add', exact: true }).click(); assert.deepEqual(await popup(), ['Add Class…', 'Add Package…']); await choose(kind); await page.locator('.rb-runc-pick-row', { hasText: name }).first().dblclick(); };
  await add('Add Package', 'demo.tools'); await page.waitForFunction(() => document.querySelectorAll('.rb-runc-coverage .rb-runc-list-row').length === 2);
  await add('Add Class', 'Echo'); await page.waitForFunction(() => document.querySelectorAll('.rb-runc-coverage .rb-runc-list-row').length === 3);
  await tables.first().getByLabel('Use demo.tools.*').uncheck(); await tables.first().locator('.rb-runc-list-row').first().dispatchEvent('mousedown'); await tables.first().getByRole('button', { name: 'Remove', exact: true }).click();
  await button('Apply').click(); await page.waitForFunction(() => calls.some(call => call[0] === 'apply')); assert.deepEqual((await calls('apply'))[0][1].rows[0].values.coverageInclude, [{ name: 'demo.tools.*', enabled: false }, { name: 'demo.Echo', enabled: true }]);
  // The button names the way the configuration was started last; the list holds the others.
  await node('Kilo').dispatchEvent('mousedown'); const buttons = () => page.locator('.rb-runc').locator('button').allInnerTexts().then(list => list.filter(text => /Run|Cover|Debug/u.test(text))); assert.ok((await buttons()).some(text => /^Cover$/u.test(text.trim())), JSON.stringify(await buttons()));
});

test('Database Script: the Add list of the Database mode, the target data sources, the SQL or its files and Before launch', { skip }, async t => {
  const { page, calls, button, popup, choose, tree } = await open(t, { change: value => ({ ...value, configurations: [] }), options: { database: true } });
  await page.locator('.rb-runc-tools').getByRole('button', { name: 'Add New Configuration' }).click();
  assert.deepEqual(await popup(), ['Compound', 'Database Script', 'tSQLt Test', 'utPLSQL Test', 'XSLT']);
  await choose('Database Script');
  assert.deepEqual(await tree(), ['Database Script', 'Unnamed']);
  assert.equal(await page.locator('.rb-runc-top').getByText('Allow multiple instances').count(), 1);
  const targets = page.locator('.rb-runc-db-list').first();
  assert.equal(await targets.locator('.rb-runc-list-empty').innerText(), 'Add the data sources to run on');
  await targets.getByRole('button', { name: 'Add' }).click();
  assert.deepEqual(await popup(), ['Demo\nmain', 'Shop\nshop']);
  await choose('Demo');
  assert.deepEqual(await targets.locator('.rb-runc-list-row').allInnerTexts(), ['Demo / main']);
  await targets.getByRole('button', { name: 'Recent' }).click();
  assert.deepEqual(await popup(), ['Nothing to add']);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-runc-db-execute input[type=radio]:checked + span').innerText(), 'Script text');
  await page.locator('.rb-runc-db-script').fill('SELECT 1;');
  await page.locator('.rb-runc-db-execute').getByText('Script files', { exact: true }).click();
  const files = page.locator('.rb-runc-db-list').nth(1);
  await files.getByRole('button', { name: 'Add' }).click();
  assert.deepEqual(await files.locator('.rb-runc-list-row').allInnerTexts(), ['D:\\work\\demo\\input.txt']);
  assert.deepEqual((await calls('pick')).map(call => call[1]), [{ title: 'Select Path' }]);
  await page.locator('.rb-runc-before-section').getByRole('button', { name: 'Add' }).click();
  assert.deepEqual(await popup(), ['Run Another Configuration', 'Launch Web Browser', 'Run External tool', 'Disconnect Data Source']);
  await page.keyboard.press('Escape');
  await button('Apply').click();
  await page.waitForFunction(() => calls.some(call => call[0] === 'apply'));
  const [[, applied]] = await calls('apply');
  assert.equal(applied.rows[0].type, 'database-script');
  assert.deepEqual([applied.rows[0].values.targets, applied.rows[0].values.scriptMode, applied.rows[0].values.scriptText, applied.rows[0].values.files],
    [[{ id: 'demo', namespace: 'main' }], 'files', 'SELECT 1;', ['D:\\work\\demo\\input.txt']]);
});

test('HTTP Request: all requests of a file or one of them, with an environment', { skip }, async t => {
  const http = { ...common, steps: [], runType: 'all', file: '', request: '', index: '', environment: '' }, { page, calls, field, button, popup, choose, box } = await open(t, { change: value => ({ ...value, configurations: [], templates: { ...value.templates, http } }) });
  await page.locator('.rb-runc-tools').getByRole('button', { name: 'Add New Configuration' }).click(); await choose('HTTP Request');
  const labels = () => page.locator('.rb-runc-grid > .rb-runc-label').allInnerTexts(), combo = name => page.locator('.rb-runc-page').getByRole('combobox', { name, exact: true });
  assert.deepEqual(await labels(), ['Environment:', 'File:']); assert.equal(await field('Run all in file').isChecked(), true); assert.equal(await combo('Environment').isDisabled(), true);
  // The choice between all and one has a line of its own over the fields.
  const [, choiceY] = await box(field('Run single request')), [environmentX, environmentY] = await box(combo('Environment')), [fileX, fileY] = await box(field('File')); assert.ok(choiceY < environmentY && environmentY < fileY && Math.abs(environmentX - fileX) < 3);
  await page.evaluate(() => { window.picked = 'D:\\work\\demo\\calls.http'; }); await page.locator('.rb-runc-field[data-key=file]').getByRole('button', { name: 'Browse…' }).click(); await page.waitForFunction(() => document.querySelector('.rb-runc-page [aria-label=File]')?.value);
  await field('Run single request').check(); assert.deepEqual(await labels(), ['Environment:', 'File:', 'Request:']);
  await combo('Request').click(); assert.deepEqual((await popup()).map(row => row.split('\n')[0]), ['list', '#2', 'run #list']); await choose('#2');
  await combo('Environment').click(); assert.deepEqual(await popup(), ['<No Environment>', 'local', 'test']); await choose('local');
  await button('Apply').click(); await page.waitForFunction(() => calls.some(call => call[0] === 'apply')); const [[, applied]] = await calls('apply'), { runType, file, request, index, environment } = applied.rows[0].values;
  assert.deepEqual([applied.rows[0].type, runType, file, request, index, environment], ['http', 'one', 'D:\\work\\demo\\calls.http', '#2', '2', 'local']);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'http-form.png') });
});

test('the older forms: Remote JVM Debug, JAR Application, Shell Script and Compound', { skip }, async t => {
  const { page, calls, field, button, popup, choose } = await open(t, { change: value => ({ ...value, configurations: [] }) });
  assert.equal(await page.locator('.rb-runc-empty').count(), 1);
  const add = async kind => { await page.locator('.rb-runc-tools').getByRole('button', { name: 'Add New Configuration' }).click(); await choose(kind); };
  await add('Remote JVM Debug');
  assert.deepEqual(await page.locator('.rb-runc-tab').allInnerTexts(), ['Configuration', 'Logs']);
  assert.equal(await page.locator('.rb-runc-args').inputValue(), '-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:5005');
  await field('Port').fill('8000');
  await page.getByRole('button', { name: 'JDK of the remote JVM' }).click();
  await choose('JDK 1.4.x');
  assert.equal(await page.locator('.rb-runc-args').inputValue(), '-Xdebug -Xrunjdwp:transport=dt_socket,server=y,suspend=n,address=8000');
  assert.equal(await page.locator('.rb-runc-run').innerText(), 'Debug');
  assert.equal(await page.locator('.rb-runc-run-more').isHidden(), true);
  assert.equal(await page.locator('.rb-runc-before-section .rb-runc-list-empty').innerText(), 'Nothing is done before the start');
  await page.getByRole('tab', { name: 'Logs' }).click();
  assert.equal(await page.getByText('Show console when a message is printed to standard output stream').count(), 1);

  await add('JAR Application');
  assert.deepEqual(await page.locator('.rb-runc-tab').allInnerTexts(), ['Configuration', 'Code Coverage', 'Logs']);
  assert.equal(await page.locator('.rb-runc-top').getByText('Allow multiple instances').count(), 1);
  await page.locator('.rb-runc-field[data-key=jar]').getByRole('button', { name: 'Browse…' }).click();
  assert.equal(await field('Path to JAR').inputValue(), 'D:\\work\\demo\\input.txt');
  // Before launch of the older forms is a list with its own toolbar.
  await page.locator('.rb-runc-before-section').getByRole('button', { name: 'Add' }).click();
  await choose('Build Project');
  assert.deepEqual(await page.locator('.rb-runc-before-section .rb-runc-list-row').allInnerTexts(), ['Build Project']);

  await add('Shell Script');
  assert.equal(await page.locator('.rb-runc-tab').count(), 0);
  await page.getByLabel('Script text', { exact: true }).first().check();
  assert.equal(await page.locator('.rb-runc-page textarea[aria-label="Script text"]').count(), 1);
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.rb-runc-problem').innerText().catch(() => ''), '');

  await add('Compound');
  assert.equal(await page.locator('.rb-runc-run-part').isHidden(), true);
  await page.locator('.rb-runc-members').getByRole('button', { name: 'Add' }).click();
  assert.deepEqual(await popup(), ['Unnamed\nRemote JVM Debug', 'Unnamed\nJAR Application', 'Unnamed\nShell Script']);
  await choose('Unnamed');
  assert.deepEqual(await page.locator('.rb-runc-members .rb-runc-list-row').allInnerTexts(), ['Unnamed']);
  await button('Apply').click();
  await page.waitForFunction(() => calls.some(call => call[0] === 'apply'));
  const [[, applied]] = await calls('apply');
  assert.deepEqual(applied.rows.map(row => row.type), ['remote', 'jar', 'shell', 'compound']);
  assert.deepEqual(applied.rows[3].values.configurations, ['new:1']);
  assert.deepEqual(applied.rows[1].values.steps, [{ kind: 'buildProject' }]);
  assert.equal(applied.rows[0].values.jdk, '1.4');
});

test('a compound names what it starts in the other mode, whose configurations are not in the tree', { skip }, async t => {
  const { page, tree } = await open(t, { options: { database: true, selectedId: 'mixed' }, change: value => ({ ...value, others: [{ id: 'web', type: 'application', name: 'Web' }],
    configurations: [{ id: 'mixed', type: 'compound', name: 'Mixed', folder: '', values: { steps: [{ kind: 'configuration', id: 'web' }], configurations: ['web'] } }] }) });
  assert.deepEqual(await tree(), ['Compound', 'Mixed']);
  assert.deepEqual(await page.locator('.rb-runc-members [role=option]').allInnerTexts(), ['Web']);
});
