'use strict';

// The windows about the application itself (desktop/workbench/rocketbrainIdeWindows.ts) and File > Print… (rocketbrainPrintWindow.ts) in
// a browser. The services of Code OSS are stand-ins here; the files are written by src/diagnostics.js and src/own-settings.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { BUILTIN, renderTemplate } = require('../src/file-code-templates');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const names = ['ICodeEditorService', 'ILanguageService', 'IConfigurationService', 'IFileService', 'IThemeService', 'ITextFileService', 'IFileDialogService', 'ILoggerService', 'IProcessService', 'IWorkbenchEnvironmentService', 'NotificationText'];
const contents = `${names.map(name => `export const ${name} = '${name}';`).join('')} export const ConfigurationTarget = { USER: 2 }; export const tokenizeToString = async (languages, text) => languages.html(text);
export const URI = { file: path => ({ scheme: 'file', path: path.replace(/\\\\/g, '/'), fsPath: path, toString: () => 'file:' + path }), joinPath: uri => URI.file(uri.fsPath.replace(/[\\\\/][^\\\\/]*$/, '')) };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const bundle = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainIdeWindows'; export * from './rocketbrainPrintWindow';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, plugins: [codeOss], ...more })).outputFiles[0].text;
let made;
const pure = async () => made ??= await (async () => { const module = { exports: {} }; new Function('module', 'exports', await bundle({ format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; })();
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'textLink-foreground': '#548af7', errorForeground: '#f75464',
  'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', focusBorder: '#3574f0', 'dropdown-background': '#2b2d30', 'dropdown-foreground': '#dfe1e5' };

test('the names for the debug logs choose a log, an extension or what is below a name', async () => {
  const { debugLogLevels, applyDebugLogs } = await pure();
  assert.deepEqual(debugLogLevels('window\n  redhat.java:trace \n\n#git:all:separate\nmain::trace::separate\nwindow:trace\nsql:debug'), [
    { name: 'window', level: 1 }, { name: 'redhat.java', level: 1 }, { name: 'git', level: 1 }, { name: 'main', level: 1 }, { name: 'sql', level: 2 }]);
  const logs = [['window', 'Window'], ['exthost1.redhat', 'Java', 'redhat.java'], ['git', 'Git', 'vscode.git'], ['gitlab', 'GitLab']].map(([id, name, extensionId]) => ({ resource: { toString: () => id }, id, name, extensionId }));
  const levels = new Map([['window', 3], ['exthost1.redhat', 4], ['git', 3], ['gitlab', 3]]), before = new Map(), changes = [];
  const service = { getRegisteredLoggers: () => logs, getLogLevel: log => levels.get(log.toString()), setLogLevel: (log, level) => { changes.push(`${log}=${level}`); levels.set(log.toString(), level); } };
  applyDebugLogs(service, 'REDHAT:trace\ngit', before); assert.deepEqual(changes.splice(0), ['exthost1.redhat=1', 'git=2']);
  applyDebugLogs(service, 'REDHAT:trace\ngit', before); assert.deepEqual(changes.splice(0), []);
  // A name that is gone gives the log back the level it had.
  applyDebugLogs(service, 'window', before); assert.deepEqual(changes.splice(0), ['window=2', 'exthost1.redhat=4', 'git=3']);
  applyDebugLogs(service, '', before); assert.deepEqual([...levels.values()], [3, 4, 3, 3]);
});

test('the memory of the Java engine is one option among others', async () => {
  const { engineMemory, driverMemory } = await pure();
  assert.deepEqual([undefined, '', '-Xmx2g', '-Da=b -Xmx1536m', '-Xmx2097152k', '-XX:MaxMetaspaceSize=1g'].map(engineMemory.read), [1024, 1024, 2048, 1536, 2048, 1024]);
  assert.deepEqual([undefined, '-Xmx2g', '-Da=-Xmx5m -Xmx1g -Db=c', '-XX:MaxMetaspaceSize=1g'].map(value => engineMemory.write(value, 4096)), ['-Xmx4096m', '-Xmx4096m', '-Da=-Xmx5m -Xmx4096m -Db=c', '-Xmx4096m -XX:MaxMetaspaceSize=1g']);
  assert.deepEqual([driverMemory.read(undefined), driverMemory.read(512), driverMemory.write(512, 900)], [768, 512, 900]);
});

test('the activity is listed by use, with the names of the windows', async () => {
  const { activityText } = await pure();
  const root = { pid: 1, name: 'C:\\Apps\\Rocketbrain.exe', load: 1.25, children: [{ pid: 2, name: 'utility', load: 0 }, { pid: 3, name: 'window', load: 7.5, children: [{ pid: 4, name: '"C:\\jdk\\bin\\java.exe"', load: 12.04 }] }] };
  assert.equal(activityText([root, { errorMessage: 'gone' }], [[3, 'window [1] (shop)']]), [' %CPU  Subsystem', '', ' 20.8  <all processes of Rocketbrain>', ' 12.0  java', '  7.5  window [1] (shop)', '  1.3  Rocketbrain'].join('\n'));
});

test('a file becomes a template that makes the same file again', async () => {
  const { templateOf, withTemplate } = await pure();
  const text = '/* Mine. */\r\npackage demo.shop;\r\n\r\npublic class Crate {\r\n    Crate() { String a = "$name #if ${x} #[[ #* $5 #1"; new Crates(); other.Crate(); }\r\n}\r\n';
  const draft = templateOf({ name: 'Crate.java', text, java: true });
  assert.deepEqual([draft.name, draft.extension, draft.reformat, draft.live], ['Crate', 'java', true, false]);
  assert.match(draft.text, /^\/\* Mine\. \*\/\npackage \$\{PACKAGE_NAME\};\n\npublic class \$\{NAME\} \{\n {4}\$\{NAME\}\(\) /u); assert.match(draft.text, /new Crates\(\); other\.Crate\(\)/u);
  const result = renderTemplate({ text: draft.text }, { NAME: 'Crate', PACKAGE_NAME: 'demo.shop', DS: '$' });
  assert.equal(result.text, text.replaceAll('\r', ''));
  assert.deepEqual(templateOf({ name: 'Crate.java', text: 'class Crate {}', java: false }).text, 'class Crate {}');
  assert.deepEqual([templateOf({ name: '.gitignore', text: '', java: true }).name, templateOf({ name: 'LICENSE', text: '', java: true }).extension], ['.gitignore', '']);
  // Saved again it replaces the one of before; a built-in name is refused.
  const first = withTemplate(BUILTIN, undefined, true, draft); assert.deepEqual(first.stored, [{ name: 'Crate', extension: 'java', text: draft.text }]);
  assert.deepEqual(withTemplate(BUILTIN, first.stored, true, { ...draft, text: 'x', live: true, reformat: false, fileName: 'web/${NAME}' }).stored, [{ name: 'Crate', extension: 'java', text: 'x', liveTemplates: true, reformat: false, fileName: 'web/${NAME}' }]);
  const builtin = BUILTIN.find(item => item.group === 'files');
  assert.match(withTemplate(BUILTIN, undefined, true, { ...draft, name: builtin.name, extension: builtin.extension }).problem, /already/u);
  assert.match(withTemplate(BUILTIN, undefined, true, { ...draft, name: 'a/b' }).problem, /cannot be the name/u);
});

// Runs in the page: the services, and what the windows did with them.
function stage(builtin) {
  const root = document.querySelector('.monaco-workbench'), store = new Map(), commands = new Map(), settings = new Map();
  const file = path => ({ scheme: 'file', path: path.replace(/\\/g, '/'), fsPath: path, toString: () => path });
  window.log = []; window.mode = 'java'; window.settings = settings; window.store = store; document.querySelector('#before').focus();
  const spans = line => line.replace(/(\/\/.*)|\b(class|int)\b|([^/\s]+|\s+|\/)/g, (whole, comment, word) => `<span class="${comment ? 'mtk5' : word ? 'mtk6' : 'mtk1'}">${whole.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`);
  window.services = {
    IWorkbenchEnvironmentService: { execPath: 'c:\\Apps\\Rocketbrain\\Rocketbrain.exe', appRoot: 'c:\\Apps\\Rocketbrain\\resources\\app', userDataPath: 'c:\\Data', extensionsPath: 'c:\\Ext', tmpDir: file('c:\\Temp'),
      logsHome: file('c:\\Data\\logs\\1'), logFile: file('c:\\Data\\logs\\1\\window1\\renderer.log'), userRoamingDataHome: file('c:\\Data\\User') },
    IProcessService: { resolveProcesses: async () => ({ pidToNames: [], processes: [{ name: 'local', rootProcess: { name: 'Rocketbrain', load: 3, children: [] } }] }) },
    IConfigurationService: { getValue: key => settings.get(key), inspect: key => ({ userValue: settings.get(key) }), updateValue: async (key, value) => { settings.set(key, value); log.push(['set', key, value]); } },
    IFileDialogService: { showSaveDialog: async ask => { log.push(['save as', ask.defaultUri?.fsPath]); return file('D:\\chosen.zip'); } },
    ILoggerService: { getRegisteredLoggers: () => [{ resource: file('window'), id: 'window', name: 'Window' }], getLogLevel: () => window.level ?? 3, setLogLevel: (resource, level) => { window.level = level; }, onDidChangeLoggers: () => ({ dispose() {} }) },
    ICodeEditorService: { getFocusedCodeEditor: () => null, getActiveCodeEditor: () => window.editor },
    ILanguageService: { html: text => text.split('\n').map(spans).join('<br/>'), guessLanguageIdByFilepathOrFirstLine: uri => uri.path.endsWith('.java') ? 'java' : null },
    IThemeService: { getColorTheme: () => ({ tokenColorMap: ['', '#bcbec4', '#1e1f22', '', '', '#7a7e85', '#cf8e6d'], getTokenStyleMetadata: type => ({ foreground: { comment: 5, keyword: 6 }[type] }) }) },
    IFileService: { resolve: async uri => ({ children: (window.files[uri.fsPath] ?? []).map(name => ({ name, resource: file(`${uri.fsPath}\\${name}`), isFile: name.includes('.'), isDirectory: !name.includes('.') })) }) },
    ITextFileService: { read: async uri => { if (uri.path.endsWith('.png')) throw Error('binary'); return { value: `class ${uri.path.split('/').pop()}\n` }; } },
  };
  const accessor = { get: id => services[id] }, dialogs = { root, closeDialog: undefined, focusBack: previous => previous?.focus(), menu() {} }, snapshot = name => ({ file: `c:\\Data\\snapshots\\${name}` });
  const answers = { 'rocketbrain.settingsFile.components': { components: [{ id: 'editor', label: 'Editor', note: '3 settings' }, { id: 'keymap', label: 'Keymap', note: '1 key' }, { id: 'sql', label: 'Database', note: '2 settings' }], file: 'c:\\Data\\User\\settings.zip' },
    'rocketbrain.settingsFile.exists': true, 'rocketbrain.settingsFile.backupFolder': 'c:\\Data\\config-backup\\2026-12-17-04-47', 'rocketbrain.project.builtinTemplates': builtin,
    'rocketbrain.diagnostics.dumpThreads': snapshot('threadDump (1).txt'), 'rocketbrain.diagnostics.memorySnapshot': snapshot('a.heapsnapshot'), 'rocketbrain.diagnostics.stopProfile': snapshot('a.cpuprofile'), 'rocketbrain.diagnostics.collectLogs': snapshot('logs.zip') };
  window.answers = answers;
  window.run = async (id, ...args) => commands.has(id) ? commands.get(id)(accessor, ...args) : (log.push(['run', id, ...args.map(item => item?.fsPath ?? item)]), answers[id]);
  const keep = { read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) }, fail = error => log.push(['fail', error.message]);
  window.ide = made.connectIdeWindows({ dialogs, java: () => mode === 'java', folder: () => 'd:\\work\\shop', run, say: (severity, message) => log.push(['say', typeof message === 'string' ? message : message.map(part => part.label ? `[${part.label}](${part.href})` : part).join('')]), fail, copy: text => log.push(['copy', text]), reveal: path => log.push(['reveal', path]),
    reload: () => log.push(['reload']), restart: () => log.push(['restart']), renamed: () => log.push(['renamed', ide.profiling()]), ...keep, command: (id, action) => commands.set(id, action) });
  window.printIt = given => { window.frame = undefined; void made.printWith(accessor, { dialogs, ...keep, say: message => log.push(['say', message]), fail, print: frame => { window.frame = frame; } }, given); };
}

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}
    body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI",sans-serif}.codicon{display:inline-block;min-height:16px}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:800px"><button id="before">before</button></div>`);
  await page.addScriptTag({ content: await bundle({ format: 'iife', globalName: 'made' }) }); await page.evaluate(stage, BUILTIN);
  const last = page.locator('.rb-gitd').last();
  return { page, dialog: last, taken: () => page.evaluate(() => log.splice(0)), logged: count => page.waitForFunction(count => log.length >= count, count), start: id => page.evaluate(id => { void run(`rocketbrain.desktop.${id}`); }, id),
    button: name => last.getByRole('button', { name, exact: true }), buttons: () => page.locator('.rb-gitd .rb-dialog-actions button').allInnerTexts(), size: () => last.evaluate(item => `${item.offsetWidth}x${item.offsetHeight}`),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); },
    closed: async () => { await page.waitForFunction(() => !document.querySelector('.rb-gitd')); assert.equal(await page.evaluate(() => document.activeElement.id), 'before'); } };
}

test('Special Files and Folders lists the places and copies them', options, async t => {
  const view = await open(t), { page } = view, rows = page.locator('.rb-ide-places tbody tr');
  await view.start('specialFiles'); await view.dialog.waitFor(); await view.shot('ide-special'); assert.equal(await view.size(), '1140x606');
  const text = await rows.evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent)));
  assert.deepEqual(text.slice(0, 4), [['Bin directory', 'C:\\Apps\\Rocketbrain'], ['Config directory', 'C:\\Data\\User'], ['IDE Installation home', 'C:\\Apps\\Rocketbrain'], ['IDE Runtime', 'C:\\Apps\\Rocketbrain\\resources\\app\\extensions\\rocketbrain\\java-engine\\jdk']]);
  assert.deepEqual(text.slice(-2), [['PROJECT BasePath', 'D:\\work\\shop'], ['System directory', 'C:\\Data']]); assert.equal(await rows.first().evaluate(row => row.offsetHeight), 25);
  await rows.nth(4).dblclick(); assert.deepEqual(await view.taken(), [['reveal', 'C:\\Data\\logs\\1']]);
  await page.locator('.rb-ide-places').focus(); await page.keyboard.press('ArrowDown'); assert.equal(await page.locator('.rb-ide-places [aria-selected=true] td').first().innerText(), 'LOGS frontend log');
  assert.deepEqual(await view.buttons(), ['Copy All to Clipboard', 'OK', 'Cancel']); await view.button('Copy All to Clipboard').click(); assert.match((await view.taken())[0][1], /^Bin directory\tC:\\Apps\\Rocketbrain\n/u);
  await page.keyboard.press('Escape'); await view.closed();
});

test('Memory Settings writes the setting of the mode, and starts the window again only when asked', options, async t => {
  const view = await open(t), { page } = view, field = page.getByLabel('Maximum Heap Size');
  await view.start('memorySettings'); await view.dialog.waitFor(); await view.shot('ide-memory'); assert.match(await view.dialog.innerText(), /\(current value: 1024\)[\s\S]*Changes will be saved to\s+C:\\Data\\User\\settings\.json/u);
  assert.deepEqual(await view.buttons(), ['Save and Restart', 'Save', 'Cancel']); assert.match(await view.size(), /^509x/u);
  await field.fill('100'); assert.equal(await view.button('Save').isDisabled(), true); assert.match(await view.dialog.innerText(), /from 256 to 65536/u);
  await field.fill('3072'); await field.press('Enter'); assert.equal(await view.dialog.count(), 1);
  await view.button('Save').click(); await view.closed(); await view.logged(1); assert.deepEqual(await view.taken(), [['set', 'rocketbrain.java.maven.importerVmOptions', '-Xmx3072m']]);
  await page.evaluate(() => { window.mode = 'database'; }); await view.start('memorySettings'); await field.fill('900'); await view.button('Save and Restart').click(); await view.closed(); await view.logged(2);
  assert.deepEqual(await view.taken(), [['set', 'rocketbrain.database.jdbcMemory', 900], ['reload']]);
});

test('the debug logs are kept, and the activity is read again while its window is open', options, async t => {
  const view = await open(t), { page } = view, text = page.getByLabel('Log names');
  await view.start('debugLogSettings'); await view.dialog.waitFor(); await view.shot('ide-logs'); assert.equal(await view.size(), '594x388');
  await text.fill('window:trace'); await text.press('End'); await text.press('Enter'); await view.button('OK').click(); await view.closed(); await page.waitForFunction(() => window.level === 1); assert.equal(await page.evaluate(() => store.get('rocketbrain.debugLog.v1')), 'window:trace\n');
  await view.start('debugLogSettings'); await text.fill(''); await view.button('OK').click(); await view.closed(); await page.waitForFunction(() => window.level === 3);
  await view.start('activityMonitor'); await view.dialog.waitFor(); assert.equal(await view.size(), '740x310'); await page.waitForFunction(() => document.querySelector('.rb-ide-text').value.includes('  3.0  Rocketbrain')); await view.shot('ide-activity');
  await page.evaluate(() => { services.IProcessService.resolveProcesses = async () => { throw Error('denied'); }; }); await page.waitForFunction(() => /could not be read: denied/u.test(document.querySelector('.rb-gitd').textContent));
  assert.deepEqual(await view.buttons(), ['OK']); await view.button('OK').click(); await view.closed();
});

test('thread dumps, snapshots and logs are told with a link to their file', options, async t => {
  const view = await open(t), { page } = view, folder = 'c:\\Data\\snapshots', link = number => `(command:rocketbrain.desktop.diagnosticFile?${number})`;
  await view.start('dumpThreads'); await view.logged(2); assert.deepEqual(await view.taken(), [['run', 'rocketbrain.diagnostics.dumpThreads', { folder }], ['say', `The thread dump is [taken]${link(0)}.`]]);
  await view.start('cpuProfiling'); await view.logged(3); assert.deepEqual((await view.taken()).slice(0, 2), [['run', 'rocketbrain.diagnostics.startProfile'], ['renamed', true]]);
  await view.start('cpuProfiling'); await view.logged(3); assert.deepEqual(await view.taken(), [['run', 'rocketbrain.diagnostics.stopProfile', { folder }], ['say', `The CPU profile is [saved]${link(1)}.`], ['renamed', false]]);
  await view.start('collectLogs'); await view.logged(2); assert.deepEqual((await view.taken())[0], ['run', 'rocketbrain.diagnostics.collectLogs', { logs: 'c:\\Data\\logs\\1', folder, about: { mode: 'Java' } }]);
  await page.evaluate(async () => { for (const index of [0, 1, 9]) await run('rocketbrain.desktop.diagnosticFile', index); });
  assert.deepEqual(await view.taken(), [['run', 'vscode.open', 'c:\\Data\\snapshots\\threadDump (1).txt'], ['reveal', 'c:\\Data\\snapshots\\a.cpuprofile']]);
});

test('settings are imported from a file in parts', options, async t => {
  const view = await open(t), { page } = view, base = 'rocketbrain.desktop.jetbrainsCodeStyle', choose = `${base}.chooseArchiveComponentsAndPreview`, apply = `${base}.applyArchiveComponents`, box = name => page.getByLabel(name, { exact: true });
  const answer = (command, value) => page.evaluate(([command, value]) => { answers[command] = value; }, [command, value]), ticked = () => page.locator('.rb-ide-parts input').evaluateAll(list => list.map(item => item.checked));
  await answer(choose, { token: 'one', source: 'settings.zip', own: true, components: [{ id: 'editor', label: 'Editor', supported: true, note: '3 settings' }, { id: 'sources', label: 'Database', supported: true, note: '' }] }); await answer(apply, { count: 4, own: true, sources: 1, skipped: 2 });
  await view.start('importSettings'); await view.dialog.waitFor(); await view.shot('ide-import'); assert.equal(await view.size(), '505x349'); assert.deepEqual(await view.buttons(), ['Select All', 'Select None', 'Invert', 'OK', 'Cancel']);
  assert.deepEqual(await ticked(), [true, true]); await box('Database').uncheck(); await view.button('OK').click(); await view.closed(); await view.logged(3);
  assert.deepEqual(await view.taken(), [['run', choose], ['run', apply, 'one', ['editor']], ['say', 'Imported from settings.zip. Settings: 4. Global data sources: 1. Enter their passwords before you connect. Not accepted: 2.']]);
  // A JetBrains file: what has no counterpart stays off, and the code style goes alone.
  await answer(choose, { token: 'two', source: 'idea.zip', components: [{ id: 'code-style', label: 'Code Style', supported: true, note: 'Indentation' }, { id: 'global-data-sources', label: 'Data sources', supported: true, note: '' }, { id: 'drivers', label: 'Drivers', supported: true, note: '' }, { id: 'keymap', label: 'Keymap', supported: false, note: '' }] });
  await view.start('importSettings'); await view.dialog.waitFor(); assert.deepEqual(await ticked(), [false, true, true, false]); assert.equal(await box('Keymap (not supported)').isDisabled(), true); assert.match(await view.dialog.innerText(), /Code Style is imported on its own/u);
  await box('Code Style').check(); assert.deepEqual(await ticked(), [true, false, false, false]); await box('Drivers').check(); assert.deepEqual(await ticked(), [false, false, true, false]);
  await view.button('Select All').click(); assert.deepEqual(await ticked(), [false, true, true, false]); await view.button('Select None').click(); assert.equal(await view.button('OK').isDisabled(), true);
  await page.keyboard.press('Escape'); await view.closed(); await view.logged(2); assert.deepEqual((await view.taken())[1], ['run', `${base}.cancel`, 'two']);
  assert.deepEqual(await page.evaluate(() => [made.importedText('a.zip', { count: 2 }), made.importedText('a.zip', { count: 2, sources: 1, drivers: 1, requiresCredentials: true })]), ['Imported from a.zip. Editor settings: 2.',
    'Imported from a.zip. Global data sources: 1. Driver descriptions: 1, not shown in Data Sources and Drivers yet. Enter the passwords here and use Test Connection. Driver JARs were not imported.']);
  await answer(choose, undefined); await view.start('importSettings'); await view.logged(1); assert.equal(await page.locator('.rb-gitd').count(), 0);
});

test('settings are exported in parts, and put back to the defaults after a question', options, async t => {
  const view = await open(t), { page } = view, backup = 'c:\\Data\\config-backup\\2026-12-17-04-47';
  await view.start('exportSettings'); await view.dialog.waitFor(); await view.shot('ide-export'); assert.equal(await view.size(), '505x349');
  assert.deepEqual(await page.locator('.rb-ide-parts .rb-dialog-choice').allInnerTexts(), ['Editor', 'Keymap', 'Database']); assert.deepEqual(await view.buttons(), ['Select All', 'Select None', 'Invert', 'OK', 'Cancel']);
  await view.button('Select None').click(); assert.equal(await view.button('OK').isDisabled(), true); await page.getByLabel('Keymap').check(); await view.button('Invert').click();
  await view.button('Browse').click(); await page.waitForFunction(() => document.querySelector('.rb-gitd input[type=text]').value === 'D:\\chosen.zip'); await view.button('OK').click();
  await page.getByRole('alertdialog', { name: 'File Already Exists' }).waitFor(); await view.button('Replace').click(); await page.waitForFunction(() => log.at(-1)?.[0] === 'say');
  assert.deepEqual((await view.taken()).slice(1), [['save as', 'C:\\Data\\User\\settings.zip'], ['run', 'rocketbrain.settingsFile.exists', { file: 'D:\\chosen.zip' }], ['run', 'rocketbrain.settingsFile.export', { ids: ['editor', 'sql'], file: 'D:\\chosen.zip' }],
    ['say', 'The settings are exported. [Show in Explorer](command:rocketbrain.desktop.diagnosticFile?0)']]);
  await view.start('restoreDefaultSettings'); await page.getByRole('alertdialog').waitFor(); await view.shot('ide-restore'); assert.match(await view.dialog.innerText(), /C:\\Data\\config-backup\\2026-12-17-04-47/u); await page.keyboard.press('Escape'); await view.closed(); assert.equal((await view.taken()).length, 1);
  await view.start('restoreDefaultSettings'); await view.button('Restore and Restart').click(); await view.closed(); await view.logged(3); assert.deepEqual((await view.taken()).slice(1), [['run', 'rocketbrain.settingsFile.restore', { folder: backup }], ['restart']]);
});

const inEditor = (page, text, selection) => page.evaluate(([text, selection]) => {
  const uri = { scheme: 'file', path: '/d:/work/shop/Crate.java', fsPath: 'd:\\work\\shop\\Crate.java', toString: () => 'crate' };
  window.editor = { getModel: () => ({ uri, getValue: () => text, getLanguageId: () => 'java', getValueInRange: () => selection.text }), getSelection: () => selection ? { isEmpty: () => false, startLineNumber: selection.line } : { isEmpty: () => true } };
}, [text, selection]);

test('Save File as Template keeps the file for New', options, async t => {
  const view = await open(t), { page } = view, name = page.getByLabel('Name', { exact: true }), text = 'package ${PACKAGE_NAME};\n\nclass ${NAME} {\n}\n'; await inEditor(page, 'package demo;\n\nclass Crate {\n}\n');
  await view.start('saveFileAsTemplate'); await view.dialog.waitFor(); await view.shot('ide-template'); assert.equal(await view.size(), '440x406'); assert.equal(await page.getByLabel('Template text').inputValue(), text);
  assert.deepEqual(await view.buttons(), ['?', 'OK', 'Cancel', 'Apply']); assert.equal(await view.button('Apply').isDisabled(), true);
  await name.fill('a/b'); await view.button('OK').click(); await page.waitForFunction(() => /cannot be the name/u.test(document.querySelector('.rb-gitd-error').textContent));
  await name.fill('Box'); await view.button('Apply').click(); await page.waitForFunction(() => log.at(-1)?.[0] === 'set'); assert.equal(await view.button('Apply').isDisabled(), true);
  await page.getByLabel('Enable Live Templates').check(); await view.button('OK').click(); await view.closed();
  assert.deepEqual((await view.taken()).at(-1), ['set', 'rocketbrain.fileTemplates', [{ name: 'Box', extension: 'java', text, liveTemplates: true }]]);
});

// The frame's document as the printer gets it, on a page of its own.
async function pagesOf(view, name) {
  const html = await view.page.evaluate(() => { const inner = frame.contentDocument; return `<!doctype html><html><head>${inner.head.innerHTML}</head><body>${inner.body.innerHTML}</body></html>`; }), page = await view.page.context().browser().newPage();
  await page.setContent(html); const bytes = await page.pdf({ preferCSSPageSize: true }), text = bytes.toString('latin1'); await page.close();
  if (process.env.RB_PD_SHOTS) fs.writeFileSync(path.join(process.env.RB_PD_SHOTS, `${name}.pdf`), bytes);
  return { count: text.match(/\/Type\s*\/Page(?!s)/gu).length, box: /\/MediaBox\s*\[([^\]]+)\]/u.exec(text)[1].trim().split(/\s+/u).map(Number).map(Math.round), html };
}

test('Print offers what the original does and makes the pages', options, async t => {
  const view = await open(t), { page } = view, tab = name => page.getByRole('tab', { name }), left = page.getByLabel('Left', { exact: true }), values = place => page.locator(`${place} input`).evaluateAll(list => list.map(item => item.value));
  await inEditor(page, Array.from({ length: 150 }, (_, index) => index % 3 ? `  int a${index} = 1 < 2; // note ${index}` : `class A${index} {`).join('\n'));
  await page.evaluate(() => printIt()); await view.dialog.waitFor(); assert.equal(await view.size(), '712x559'); await view.shot('print-settings');
  assert.deepEqual(await page.locator('.rb-print-scopes .rb-dialog-choice').allInnerTexts(), ['File Crate.java', 'Selected text', 'All files in directory D:\\work\\shop', 'Include subdirectories']);
  assert.deepEqual(await page.locator('.rb-print-scopes input').evaluateAll(list => list.map(item => [item.checked, item.disabled])), [[true, false], [false, true], [false, false], [false, true]]);
  assert.equal(await page.getByLabel('Paper size').evaluate(list => list.selectedOptions[0].textContent), 'A4    (210 x 297 mm)'); assert.deepEqual(await view.buttons(), ['?', 'Print', 'Cancel', 'Apply']);
  await tab('Header and Footer').click(); await view.shot('print-head'); assert.deepEqual(await values('.rb-print-line'), ['File - $FILE$', 'Page $PAGE$ of $TOTALPAGES$']);
  await page.keyboard.press('ArrowRight'); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Advanced'); await view.shot('print-advanced'); assert.deepEqual(await values('.rb-print-margins'), ['0.5', '1.0', '1.0', '1.0']);
  await left.fill('9'); await tab('Settings').click(); await view.button('Print').click(); assert.match(await view.dialog.innerText(), /Left: enter a margin/u); await left.fill('0,75');
  await view.button('Print').click(); await view.closed(); await page.waitForFunction(() => window.frame); const plain = await pagesOf(view, 'print-plain');
  assert.ok(plain.count >= 3, String(plain.count)); assert.deepEqual(plain.box, [0, 0, 595, 842]); assert.equal(plain.html.match(/class="line"/gu).length, 150);
  assert.match(plain.html, /@top-left \{ content: "File - " "Crate\.java"/u); assert.match(plain.html, /@bottom-center \{ content: "Page " counter\(page\) " of " counter\(pages\)/u); assert.match(plain.html, /margin: 0\.5in 1in 1in 0\.75in/u);
  assert.match(plain.html, /<span class="number"> {2}1<\/span><span class="text"><span style="font-weight: bold;">class<\/span>/u); assert.match(plain.html, /<span style="font-style: italic;">\/\/ note 1<\/span>/u); assert.doesNotMatch(plain.html, /color: rgb/u);
  // The next time begins with what was chosen. Color, landscape, no numbers, no border.
  await page.evaluate(() => { frame.contentWindow.dispatchEvent(new Event('afterprint')); printIt(); }); await view.dialog.waitFor(); assert.match(await page.evaluate(() => store.get('rocketbrain.print.v1')), /"left":0\.75/u);
  for (const name of ['Show line numbers', 'Show border', 'Syntax printing']) await page.getByLabel(name).uncheck();
  await page.getByLabel('Color printing').check(); await page.getByLabel('Landscape').check(); await page.getByLabel('Paper size').selectOption('Letter'); await view.button('Print').click(); await page.waitForFunction(() => window.frame);
  const wide = await pagesOf(view, 'print-color'); assert.deepEqual(wide.box, [0, 0, 792, 612]); assert.doesNotMatch(wide.html, /class="number"|class="frame"|font-weight/u); assert.match(wide.html, /<span style="color: rgb\(\d+, \d+, \d+\);">class<\/span>/u);
});

test('Print takes a text that is in no editor', options, async t => {
  const view = await open(t), { page } = view; await page.evaluate(() => printIt({ name: 'Output', text: 'main> select 1 < 2\r\n\n  1 row retrieved' })); await view.dialog.waitFor();
  assert.deepEqual(await page.locator('.rb-print-scopes .rb-dialog-choice').allInnerTexts(), ['File Output', 'Selected text', 'All files in directory', 'Include subdirectories']); assert.deepEqual(await page.locator('.rb-print-scopes input').evaluateAll(list => list.map(item => item.disabled)), [false, true, true, true]);
  await view.button('Print').click(); await page.waitForFunction(() => window.frame); assert.deepEqual(await page.evaluate(() => [...frame.contentDocument.querySelectorAll('.line')].map(line => line.textContent)), ['1main> select 1 < 2', '2', '3  1 row retrieved']);
});

test('Print takes the selection, or the files of a directory', options, async t => {
  const view = await open(t), { page } = view; await inEditor(page, 'a\nb\nc', { text: 'b', line: 2 });
  await page.evaluate(() => printIt()); await view.dialog.waitFor(); assert.equal(await page.getByLabel('Selected text').isChecked(), true); await view.button('Print').click(); await page.waitForFunction(() => window.frame);
  assert.equal(await page.evaluate(() => frame.contentDocument.querySelector('.line').textContent), '2b');
  await page.evaluate(() => { window.files = { 'd:\\work\\shop': ['Two.java', 'One.java', 'logo.png', 'deep'], 'd:\\work\\shop\\deep': ['Three.java'] }; printIt(); }); await view.dialog.waitFor();
  await page.getByLabel(/^All files in directory/u).check(); await page.getByLabel('Include subdirectories').check(); await view.button('Print').click(); await page.waitForFunction(() => window.frame);
  const all = await pagesOf(view, 'print-folder'); assert.equal(all.count, 3); assert.deepEqual(all.html.match(/"\w+\.java"/gu), ['"One.java"', '"Two.java"', '"Three.java"']);
  assert.deepEqual((await view.taken()).find(item => item[0] === 'say'), ['say', 'Not printed, as they hold no text: logo.png']);
});
