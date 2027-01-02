'use strict';

// What becomes of a small popup when a key such as Alt+1 takes the focus out of it (endWithFocus in desktop/workbench/rocketbrainToolWindowLayouts.ts).
// It used to stay over the editor, where no key reached it any more, not even Escape. Every popup is the real one here, in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { openFind } = require('./helpers/find-window-page');
const { fakeDocument, fakeVscode } = require('./helpers/fake-document');
const { registerLiveTemplates } = require('../src/live-templates');

const runtime = browserRuntime(), options = { skip: runtime.skip }, css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
const names = { AskWindows: 'connectAskWindows', DatabaseDialogs: 'ddlSourcePage', DataTransfer: 'showImportData', DatabaseExplorer: 'showKindFilter', DefinitionPopup: 'showDefinitionPopup', Documentation: 'showDocumentationSize', EditorBanner: 'showBannerOptions, showSdkPopup, showSqlDialectsDialog', FileActions: 'showFilePathPopup', GitBranches: 'createGitCommitWindow, showGitBranches, showGitCompareBranch',
  GitDialogs: 'gitDialog, keepDialogFocus, showGitRun', IssueNavigationPage: 'createIssueNavigationPage', LiveTemplatesPage: 'createLiveTemplates', GitWindow: 'createGitWindow', SearchEverywhere: 'showSearchEverywhere', MarkupWindows: 'showRegionList', NewElement: 'showNewListPopup, showNewNamePopup', ProjectDialogs: 'showProjectDialog', StructureControls: 'showStructurePopup', RecentFiles: 'showRecentFiles', RunConfigurations: 'openRunConfigurationsDialog', RunWidget: 'openRunPopup',
  SqlConsoleToolbar: 'createSqlConsoleToolbar', TableEditor: 'showViewEditor', TargetList: 'showTargetList', ToolWindowLayouts: 'showDocumentationPopup, showRecordedMenu, showSwitcher', TreeKeys: 'showBookmarkKeys', TreeSearch: 'showFileStructure', UsagesPopup: 'showUsagesPopup' };
let bundle; const script = () => bundle ??= workbenchBundle(Object.entries(names).map(([file, list]) => `export { ${list} } from './rocketbrain${file}';`).join('\n'));

// The page: the editor and its toolbar, a tool window that Alt+1 opens and one with a page of its own that Alt+6 opens, and a window that Ctrl+J opens over all.
const templates = registerLiveTemplates(fakeVscode(fakeDocument(''), { settings: {} }).vscode).commands.describe({ setting: {} });
async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${css}body{margin:0;font:13px "Segoe UI"}.monaco-workbench{position:relative;height:760px}</style><div class="monaco-workbench rb-workbench"><button id="opener">opener</button>
    <div class="part editor" style="position:absolute;left:300px;top:40px;width:700px;height:300px"><div class="content"><div class="editor-group-container active"><div class="breadcrumbs-below-tabs" style="display:flex;height:28px"><div class="breadcrumbs-control">crumbs</div></div><div class="editor-container"><textarea id="before"></textarea></div></div></div></div>
    <button id="execute">Run SQL</button><input id="tool"><iframe id="frame" srcdoc="<input>"></iframe></div>`);
  await page.addScriptTag({ content: await script() });
  await page.evaluate(templates => {
    const root = document.querySelector('.monaco-workbench'), byId = id => document.getElementById(id), before = byId('before'), tool = byId('tool'), frame = byId('frame'), element = (tag, name) => { const made = document.createElement(tag); made.className = name; return made; };
    let isMenu; const at = { x: 320, y: 120 }, menu = (point, label, entries) => { isMenu?.(); isMenu = made.showRecordedMenu(root, point, label, entries); }, host = window.host = { root, closeDialog: undefined, element, menu, scopes: async () => [{ id: 'all', label: 'All Places' }] };
    const take = answer => { window.answer = 'waiting'; void Promise.resolve(answer).then(value => { window.answer = value ?? 'nothing'; }); }, back = () => before.focus(), rows = ['one', 'two', 'three'].map(label => ({ label, name: label, text: label, detail: '', where: 'src', level: 0, depth: 0, icon: 'symbol-class' }));
    const row = label => ({ label, icon: 'file', open() { window.answer = label; } }), context = { isWorkspaceTrusted: true, 'rocketbrain.sqlToolbarRunnable': true, 'rocketbrain.sqlToolbarAutocommit': true, 'rocketbrain.dbFiles.managedConsoleActive': true, 'rocketbrain.sqlToolbarExplainable': true };
    // What the workbench does with the keys that a popup leaves to it.
    const act = event => { if (event.altKey && event.key === '1') tool.focus(); else if (event.altKey && event.key === '6') frame.contentWindow.focus(); else if (event.ctrlKey && event.key === 'j') { event.preventDefault(); over(); } };
    const over = () => { const had = document.activeElement, field = element('input', 'over'); field.addEventListener('keydown', key => { if (key.key === 'Escape') { field.remove(); had?.focus?.(); } }); root.append(field); field.focus(); };
    window.addEventListener('keydown', act);
    // A popup that keeps the keys it does not know never lets one out by itself; something that hears them first may still take the focus.
    window.first = isOn => { document.removeEventListener('keydown', act, true); if (isOn) document.addEventListener('keydown', act, true); };
    const definition = name => ({ uri: `file:///${name}`, line: 1, endLine: 2, at: { line: 1, column: 1 }, name, owner: name, kind: 'class', where: 'demo' });
    const code = box => { const field = element('textarea', 'code'); box.append(field); return { show() {}, focus: () => field.focus(), dispose() {} }; };
    const page = { list: element('div', ''), before: () => { page.list.remove(); } };
    const ddl = () => { page.before(); page.list = element('div', ''); page.list.append(made.ddlSourcePage(document, { id: 's', name: 'DDL', files: [], dialects: ['MySQL'], dialect: 'MySQL', autoSync: true }, () => { window.answer = 'picked'; }, false)); root.append(page.list); return page.list.querySelector('[aria-label="Add"]'); };
    window.openers = {
      'Go to Implementation(s)': () => take(made.showTargetList(root, { left: at.x, bottom: at.y }, { title: 'Implementations', rows }).answer),
      'Mnemonic bookmark': () => take(made.showBookmarkKeys(root, { ...at, top: 100 }, {}, back).answer),
      'Show Usages': () => take(made.showUsagesPopup(host, { caption: 'Usages', name: 'one', where: 'All Places', places: [{ uri: 'file:///a/One.java', line: 1, column: 1, endLine: 1, endColumn: 4, type: 'Read' }] }, () => 'one = 1', at, back).answer),
      'Recent Files': () => { window.answer = 'nothing'; made.showRecentFiles(root, { tools: [row('Project')], files: [row('One.java'), row('Two.java')], edited: [], editedOnly: false, locations() {} }); },
      'Switcher': () => { window.answer = 'nothing'; made.showSwitcher(root, [row('Project')], [row('One.java'), row('Two.java')], 1, false); },
      'File Structure': () => take(new Promise(done => made.showFileStructure(root, { title: 'data.json', rows }, done, back))),
      'Filter of Database Explorer': () => { window.answer = 'nothing'; made.showKindFilter(root, at, [{ kind: 'table', label: 'Tables', shown: true }, { kind: 'view', label: 'Views', shown: true }], () => { window.answer = 'changed'; }); },
      'Font size of the documentation': () => { window.answer = 'nothing'; made.showDocumentationSize(root, at, 2, () => { window.answer = 'changed'; }); },
      'Setup SDK': () => take(made.showSdkPopup(host, [{ label: '21', path: 'C:/jdks/21' }], at)),
      'Options of a banner': () => take(made.showBannerOptions(host, [{ label: 'Hide' }], { right: 600, y: 120 })),
      'File Path': () => take(made.showFilePathPopup(host, [{ label: 'One.java', path: 'D:/one/One.java', folder: false }, { label: 'one', path: 'D:/one', folder: true }], at)),
      'New': () => take(made.showNewListPopup(host, { title: 'New', at, rows: [{ id: 'file', label: 'File' }, { id: 'more', label: 'Other', rows: [{ id: 'in', label: 'Inner' }] }] })),
      'New Java Class': () => take(made.showNewNamePopup(host, { token: 1, title: 'New Java Class', kinds: [{ label: 'Class' }, { label: 'Interface' }] }, async () => ({ done: true })).then(done => done || undefined)),
      'Copy Path/Reference…': () => take(made.showProjectDialog(host, { kind: 'paths', title: 'Copy', paths: [{ id: 'absolute', label: 'Absolute Path', detail: 'D:/one' }] })),
      'A list of Project Structure': () => take(made.showStructurePopup(host, rows.map(({ label }) => ({ id: label, label })), at, { label: 'List' })),
      'Go to Custom Folding': () => take(made.showRegionList(root, 'Go to Custom Folding', rows, back)),
      'The list of the run widget': () => { window.answer = 'nothing'; const popup = made.openRunPopup(root, { label: 'Run', at, entries: () => [{ title: 'Echo', run() { window.answer = 'Echo'; }, buttons: [{ label: 'More', icon: 'more', run: beside => made.openRunPopup(root, { label: 'More', at: beside(), owner: popup, entries: () => [{ title: 'Delete', run() { window.answer = 'Delete'; } }] }) }] }] }); },
      'Quick Definition': () => { window.answer = 'nothing'; made.showDefinitionPopup({ root, menu, code, open() { window.answer = 'opened'; }, find() { window.answer = 'found'; }, closed: stays => { if (stays) back(); } }, { ...at, line: 18 }, [definition('one'), definition('two')]); },
      'Quick Documentation': () => { window.answer = 'nothing'; const body = element('div', ''); body.textContent = 'What it does'; const popup = made.showDocumentationPopup(root, { left: at.x, top: 100, bottom: at.y }, 'one', body, { more: point => menu(point, 'Documentation', [{ title: 'Font Size…', run: () => made.showDocumentationSize(root, point, 2, () => undefined) }]) }); popup.focus(); },
      'A menu of a tool window': () => { window.answer = 'nothing'; menu(at, 'Options', [{ title: 'Group by', rows: [{ title: 'Module', run() { window.answer = 'Module'; } }] }, { title: 'Hide', run() { window.answer = 'Hide'; } }]); },
      'Surround With': () => take(bar.chooseStatement({ statements: [{ label: 'one', start: 0, end: 1 }, { label: 'two', start: 2, end: 3 }] })),
      'Unwrap/Remove…': () => take(bar.chooseUnwrap({ name: 'Unwrap', choices: [{ label: 'one', keep: [], gone: [] }, { label: 'two', keep: [], gone: [] }] })),
      'Recent Find Usages': () => take(bar.chooseRecentUsages({ choices: [{ label: 'one' }, { label: 'two' }] })),
      'File Resolve Mode': () => { window.answer = 'nothing'; document.querySelector('.rb-sql-console-resolve').click(); },
      'Explain': () => { window.answer = 'nothing'; document.querySelector('[aria-label="Explain"]').click(); },
      'Current schema': () => { window.answer = 'nothing'; }, 'Transaction settings': () => { window.answer = 'nothing'; }, 'The rest of a narrow toolbar': () => { window.answer = 'nothing'; },
      'Add of a DDL data source': () => { window.answer = 'nothing'; ddl().click(); },
    };
    // The lists of the dialogs. A dialog that is left over goes before the next one.
    const run = { allowMultiple: false, steps: [], showSettings: false, activate: true, focus: false, saveOutput: false, outputFile: '', showStdout: false, showStderr: false, vmArgs: '-Xmx1g -Da=b', args: '', workingDirectory: 'D:/one', env: {}, envFiles: [], parentEnv: true, redirect: false, input: '', jre: '', projectUri: 'file:///D:/one', module: 'one', mainClass: 'demo.Echo', projectName: 'one', shorten: '', changeClasspath: false, classpath: [], noModulePath: false };
    const maven = { ...run, goals: 'verify', profiles: '', checksum: '', failPolicy: '', userSettings: '', localRepository: '', threads: '', multiModule: '', properties: {} }, model = (type, values) => ({ sessionId: 's', restricted: false, selectedId: 'echo', root: 'D:/one', configurations: [{ id: 'echo', type, name: 'Echo', folder: '', shared: '.run/Echo.run.xml', values: { ...values } }], templates: { [type]: values }, projects: [{ uri: 'file:///D:/one', name: 'one', tool: 'maven', jdk: 'C:/jdks/21', root: 'D:/one', buildOnly: false }], jdks: [{ path: 'C:/jdks/21', version: '21', name: '21' }] });
    const configurations = (type = 'application', values = run) => void made.openRunConfigurationsDialog(host, { execute: async command => command.endsWith('.open') ? model(type, values) : {}, pick: async () => undefined, changed() {}, fail() {} });
    Object.assign(openers, {
      'Modify options of Merge': () => take(made.showGitRun(host, { title: 'Merge', command: 'git merge', ok: 'Merge', width: 505, branch: { value: '', list: ['main'] }, options: { title: 'Add Options', rows: [{ flag: '--no-ff', text: 'Create a merge commit' }, { flag: '--squash', text: 'One commit' }], apart: [] } })),
      'Settings of the statements': () => take(made.showViewEditor(host, { title: 'Modify', family: 'sqlite', name: 'v', definer: '', source: 'select 1' }, { preview: async () => ({ text: 'create view v' }), apply: async () => ({}) })),
      'A place to import to': () => take(made.showImportData(host, { from: [{ kind: 'table', source: 's', schema: 'main', name: 'item' }], temporary: 'D:/temp', charsets: ['UTF-8'] }, async action => action === 'places' ? { sources: [{ id: 's', name: 'shop', schemas: ['main'] }] } : { columns: [], rows: [], note: '', tables: [], table: '', existing: false })),
      'SQL dialect of a file': () => take(made.showSqlDialectsDialog(host, { rows: [{ key: 'a', path: 'one/a.sql', dialect: 'MySQL' }], dialects: ['MySQL', 'SQLite'] })),
      'Add Run Options': () => configurations(), 'Add Run Options of Maven': () => configurations('maven', maven), 'The larger field of an argument': () => configurations(), 'Place of a shared configuration': () => configurations(),
      'Add of Issue Navigation': () => { page.before(); page.list = element('div', ''); root.append(page.list); made.createIssueNavigationPage(host, { content: page.list, java: true, layer: () => root, value: () => [], stage() { window.answer = 'staged'; } }).render(); },
      'Applicable contexts of a template': () => { page.before(); page.list = element('div', 'rb-settings-content'); root.append(page.list); const live = made.createLiveTemplates(host, { mode: 'java', usable: true, value: () => undefined, load: async () => templates, dialogs: host, state: { open: new Set(['Java']), scroll: 0 }, stage() { window.answer = 'staged'; } }), row = element('div', 'rb-settings-field'); row.append(live.element); page.list.append(live.defaultRow, row); live.attached(); },
    });
    const branch = (name, more) => ({ name, commit: 'a', ahead: 0, behind: 0, ...more }), repo = { key: 'r', name: 'shop', root: 'D:/shop', favorites: ['main'], recent: ['feature', 'main'], repositories: [{ key: 'r', name: 'shop' }], refs: { head: 'a', branch: 'main', remotes: ['origin'], tags: [], local: [branch('main', { current: true }), branch('feature')], remote: [branch('origin/main', { remote: 'origin' })] } };
    const git = window.git = { ...host, notify() {}, copy() {}, run: async () => undefined, project: () => 'shop', mode: () => 'java', readState: () => null, writeState() {}, pickFile: async () => undefined, pickFolder: async () => undefined, openFolder() {}, request: async op => op === 'open' ? repo : op === 'changes' ? { files: [], unversioned: [], last: null } : [] };
    const actions = { refMenu: () => [{ title: 'Checkout', run() { window.answer = 'Checkout'; } }], current: () => undefined, currentFileDiff() { window.answer = 'compared'; }, fetch: () => made.gitDialog(git, { title: 'Log In', width: 300 }, body => { const field = element('input', ''); body.append(field); return { focus: field, read: () => 'in' }; }) }, handle = { reload: async () => {}, repo: () => repo, option: name => name === 'commitMessages' ? ['First', 'Second'] : undefined, actions };
    const shell = () => { page.before(); page.list = element('div', 'pane-body'); page.list.style.cssText = 'position:absolute;left:0;top:350px;width:1000px;height:380px'; root.append(page.list); return page.list; };
    const search = { root, mode: () => 'java', run: async () => ({ revision: 0, items: [], rows: [] }), ready: async () => {}, hold(close) { host.closeDialog = close; }, release() { host.closeDialog = undefined; }, enabled: () => false, menu: { items: () => [], holds: () => false, runs: () => false }, pages: () => [], setting: { has: () => false, get: () => undefined, set: async () => {} } };
    Object.assign(openers, {
      'Git Branches': () => void made.showGitBranches(git, handle, byId('opener'), () => { window.answer = 'commit'; }),
      'Select Branch to Compare': () => void made.showGitCompareBranch(git, handle, 'a.txt'),
      'Go to Hash/Branch/Tag': () => made.createGitWindow(git).attach(shell()),
      'Commit Message History': () => made.createGitCommitWindow(git, handle).attach(shell()),
      'Search Everywhere': () => made.showSearchEverywhere(search),
    });
    window.tidy = () => { host.closeDialog?.(); page.before(); for (const left of root.querySelectorAll('.rb-dialog-backdrop, .rb-ps-backdrop')) left.remove(); host.closeDialog = undefined; made.showRecordedMenu(root, at, 'x', [{ title: 'x' }])(); };
    const commands = {}; made.connectAskWindows({ root, on: (id, _, run) => { commands[id] = run; }, run: async () => undefined });
    window.bar = made.createSqlConsoleToolbar({ root, window, styles: '', openParametersWindow: async () => { throw Error('not here'); }, editorPart: document.querySelector('.part.editor'), mode: () => 'database', context: key => context[key], activeResource: () => ({ scheme: 'rocketbrain-console', path: '/c/console.sql', toString: () => 'rocketbrain-console:///c/console.sql' }),
      globalExecute: () => byId('execute'), onEditorChange: () => ({ dispose() {} }), execute: async command => command.endsWith('schemaState') ? { database: 'shop', introspected: 'shop', available: ['shop', 'test'] } : command.endsWith('transactionState') ? { autocommit: true, transactionIsolation: 'READ COMMITTED', transactionIsolationSelection: 'database-default', inTransaction: false, outcomeUnknown: false, needsReconnect: false } : undefined, error: () => {}, focusEditor: back }); bar.refresh();
    before.focus();
  }, templates);
  await page.waitForFunction(() => document.getElementById('frame').contentDocument?.querySelector('input'));
  const seen = selector => page.locator(selector).count(), focused = () => page.evaluate(() => { const now = document.activeElement; return now.id || now.className || now.tagName; });
  // A page inside a frame takes the focus without a word to this one, so a popup looks after it a moment later.
  const gone = selector => page.waitForFunction(selector => !document.querySelector(selector), selector, { timeout: 3000 }).catch(() => undefined);
  const part = selector => page.locator(`${selector}:visible`).count(), holds = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].some(popup => popup.contains(document.activeElement)), selector);
  return { page, seen, part, holds, gone, focused, answer: () => page.evaluate(() => window.answer), press: async (...list) => { for (const key of list) await page.keyboard.press(key); await page.waitForTimeout(25); },
    start: async (name, isKept = false, more) => { await page.evaluate(() => { first(false); tidy(); document.getElementById('before').focus(); }); await page.evaluate(name => { window.answer = 'nothing'; openers[name](); }, name); await more?.(page); await page.evaluate(isKept => first(isKept), isKept); await page.waitForTimeout(40); } };
}

// The popup, whether it keeps the keys it does not know, and where Escape leaves the focus when that is not the editor.
const popups = [
  ['Go to Implementation(s)', '.rb-vision-choose'], ['Mnemonic bookmark', '.rb-bookmark-keys', true], ['Show Usages', '.rb-up'], ['Recent Files', '.rb-switcher'], ['Switcher', '.rb-switcher'], ['File Structure', '.rb-file-structure', true],
  ['Filter of Database Explorer', '.rb-db-filter'], ['Font size of the documentation', '.rb-doc-size'], ['Setup SDK', '.rb-sdk-popup'], ['Options of a banner', '.rb-banner-options'], ['File Path', '.rb-file-path-popup'], ['New', '.rb-new-popup', true], ['New Java Class', '.rb-new-popup', true],
  ['Copy Path/Reference…', '.rb-pd-paths', true], ['A list of Project Structure', '.rb-ps-popup'], ['Go to Custom Folding', '.rb-mk-regions'], ['The list of the run widget', '.rb-run-popup'], ['Quick Definition', '.rb-qd'], ['Quick Documentation', '.rb-source-doc'],
  ['A menu of a tool window', '.rb-tool-window-context-menu'], ['Surround With', '.rb-sql-statement-chooser'], ['Unwrap/Remove…', '.rb-sql-statement-chooser'], ['Recent Find Usages', '.rb-recent-usages'], ['File Resolve Mode', '.rb-sql-console-menu', false, 'rb-sql-console-resolve'], ['Explain', '.rb-sql-console-menu', false, 'Explain'], ['Add of a DDL data source', '.rb-dds-menu', false, 'rb-dds-adds'],
  ['Modify options of Merge', '.rb-gitd-popup', false, 'rb-gitd-run-options', page => page.click('.rb-gitd-run-options')], ['Settings of the statements', '.rb-te-settings', true, 'Settings', page => page.click('.rb-dbd-preview-head [aria-label="Settings"], [aria-label="Settings"]')],
  ['A place to import to', '.rb-dt-popup', true, 'Choose', page => page.click('.rb-dt-place [aria-label="Choose"]')], ['SQL dialect of a file', '.rb-sqld-pick', false, 'rb-sqld-table', async page => { await page.focus('.rb-sqld-table'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('F2'); }],
  ['Add Run Options', '.rb-runc-options', true, 'rb-runc-modify-link', page => page.click('.rb-runc-head .rb-runc-modify-link')], ['The larger field of an argument', '.rb-runc-expanded', true, 'VM options', page => page.locator('.rb-runc-field').filter({ has: page.getByLabel('VM options', { exact: true }) }).locator('.rb-runc-field-icons > *').last().click()],
  ['Place of a shared configuration', '.rb-runc-balloon', true, 'Store configuration file in', page => page.click('[aria-label="Store configuration file in"]')], ['Add of Issue Navigation', '.rb-issue-menu', false, 'Add…', page => page.click('[aria-label="Add…"]')],
  ['Applicable contexts of a template', '.rb-live-templates-contexts', false, 'rb-live-templates-change', async page => { await page.locator('.rb-live-templates-row').filter({ hasText: 'sout' }).first().click(); await page.click('.rb-live-templates-change'); }],
  ['Git Branches', '.rb-gitb', false, 'opener'], ['Select Branch to Compare', '.rb-gitb-compare'], ['Go to Hash/Branch/Tag', '.rb-gitw-popup', true, 'Go to Hash/Branch/Tag', page => page.click('[aria-label="Go to Hash/Branch/Tag"]')],
  ['Commit Message History', '.rb-gitc-history', false, 'rb-gitc-message', page => page.click('[aria-label="Commit Message History"]')], 
  // Only the keys of its preview leave the window. A field stands in for the editor there, once the first search has drawn.
  ['Search Everywhere', '.rb-se', false, 'before', async page => { await page.locator('.rb-se-nothing').getByText('Nothing found.').waitFor({ state: 'attached' }); await page.evaluate(() => { const lower = document.querySelector('.rb-se-preview'), field = document.createElement('textarea'); lower.hidden = false; lower.append(field); field.focus(); }); }],
  ['Current schema', '.rb-sql-console-schema-menu', false, 'rb-sql-console-schema', async page => { await page.locator('.rb-sql-console-toolbar button').filter({ hasText: 'schema' }).click(); await page.waitForSelector('.rb-sql-console-schema-menu'); }],
  ['Transaction settings', '.rb-sql-console-menu', false, 'Tx: Auto', async page => { await page.locator('.rb-sql-console-toolbar button').filter({ hasText: 'Tx:' }).click(); await page.waitForSelector('.rb-sql-console-menu'); }],
  // The focus is on the button that shows the row, in the editor part, until a key leads out of there.
  ['The rest of a narrow toolbar', '.rb-sql-console-overflow', false, 'before', async page => { await page.evaluate(() => { document.querySelector('.part.editor').style.width = '330px'; bar.refresh(); }); await page.mouse.move(2, 2); const more = await page.locator('.rb-sql-console-more').boundingBox(); await page.mouse.move(more.x + more.width / 2, more.y + more.height / 2); await page.waitForSelector('.rb-sql-console-overflow'); }],
];
test('a key that takes the focus out of a popup ends it, chooses nothing and keeps the focus', options, async t => {
  const view = await open(t);
  for (const [name, selector, isKept, , more] of popups) for (const [key, place] of [['Alt+1', 'tool'], ['Alt+6', 'frame']]) await t.test(`${name}: ${key}`, async () => {
    await view.start(name, isKept, more); assert.equal(await view.seen(selector), 1, 'it is open'); const before = await view.answer(); await view.press(key); await view.gone(selector);
    assert.deepEqual([await view.seen(selector), await view.focused(), await view.answer()], [0, place, before === 'waiting' && !more ? 'nothing' : before]);
  });
});

test('Escape in a window that a key opened over a popup leads back to where the popup was opened', options, async t => {
  const view = await open(t);
  for (const [name, selector, isKept, place = 'before', more] of popups) await t.test(name, async () => {
    await view.start(name, isKept, more); await view.press('Control+j'); assert.deepEqual([await view.seen(selector), await view.focused()], [0, 'over']); await view.page.evaluate(() => first(false)); await view.press('Escape'); assert.match(await view.page.evaluate(() => `${document.activeElement.id} ${document.activeElement.className} ${document.activeElement.getAttribute('aria-label')}`), new RegExp(`(?:^| )${place}(?: |$)`)); assert.equal(await view.answer(), more && await view.answer() === 'waiting' ? 'waiting' : 'nothing');
  });
});

// A menu, a second list or a dialog of a popup stands beside it. What opens each, and whether the two keep the keys they do not know.
const found = page => page.locator('.rb-se-nothing').getByText('Nothing found.').waitFor({ state: 'attached' });
const parts = [
  ['Show Usages', '.rb-up', '.rb-tool-window-context-menu', page => page.click('.rb-up-scope')], ['Quick Definition', '.rb-qd', '.rb-tool-window-context-menu', page => page.click('[aria-label="Show Options Menu"]')], ['Quick Definition', '.rb-qd', '.rb-qd-list', page => page.click('.rb-qd-choice')],
  ['Quick Documentation', '.rb-source-doc', '.rb-tool-window-context-menu', page => page.click('.rb-source-doc-more')], ['Quick Documentation', '.rb-source-doc', '.rb-doc-size', async page => { await page.click('.rb-source-doc-more'); await page.locator('.rb-tool-window-context-menu button').first().click(); }],
  ['New', '.rb-new-popup', '.rb-new-popup ~ .rb-new-popup', async page => { await page.keyboard.press('End'); await page.keyboard.press('ArrowRight'); }, true],
  ['The list of the run widget', '.rb-run-popup', '.rb-run-popup ~ .rb-run-popup', page => page.click('.rb-run-popup-button')], ['Add Run Options of Maven', '.rb-runc-options', '.rb-ps-popup', async page => { if (!await page.locator('.rb-runc-options').count()) await page.click('.rb-runc-head .rb-runc-modify-link'); await page.click('#rb-runc-option-checksum'); }, false, 'rb-runc-modify-link'],
  ['Git Branches', '.rb-gitb', '.rb-tool-window-context-menu', page => page.click('.rb-gitb [aria-label="Settings"]'), false, 'opener'], ['Search Everywhere', '.rb-se', '.rb-se-popup', async page => { await found(page); await page.evaluate(() => { document.querySelector('.rb-se-history').click(); const row = document.createElement('button'); document.querySelector('.rb-se-popup').append(row); row.focus(); }); }],
];
test('a popup stays while the focus is in a part of its own, and a key that leads out of that part ends both', options, async t => {
  const view = await open(t);
  for (const [name, selector, own, more, isKept, place = 'before'] of parts) await t.test(`${name}: ${own}`, async () => {
    await view.start(name, isKept, more); await view.press('ArrowDown'); assert.deepEqual([await view.seen(selector) > 0, await view.part(own)], [true, 1], 'both are open');
    await view.press('Escape'); assert.deepEqual([await view.seen(selector) > 0, await view.part(own), await view.holds(selector)], [true, 0, true], 'Escape closes the part alone');
    await more(view.page); assert.equal(await view.part(own), 1); await view.press('ArrowDown', 'Alt+1'); assert.deepEqual([await view.seen(selector), await view.part(own), await view.focused()], [0, 0, 'tool']);
    await view.start(name, isKept, more); await view.press('ArrowDown', 'Control+j'); assert.deepEqual([await view.seen(selector), await view.part(own), await view.focused()], [0, 0, 'over']); await view.page.evaluate(() => first(false)); await view.press('Escape'); assert.ok((await view.focused()).split(' ').includes(place));
  });
  await t.test('Git Branches: what Fetch asks', async () => {
    await view.start('Git Branches'); await view.page.focus('.rb-gitb [aria-label="Fetch"]'); await view.press('Enter'); assert.deepEqual([await view.seen('.rb-gitb'), await view.holds('.rb-gitd')], [1, true]);
    await view.press('Escape'); assert.deepEqual([await view.seen('.rb-gitd'), await view.holds('.rb-gitb')], [0, true]); await view.press('Alt+1'); assert.deepEqual([await view.seen('.rb-gitb'), await view.focused()], [0, 'tool']);
  });
});

test('the focus that goes without a key, or by a press, ends nothing by itself', options, async t => {
  const view = await open(t), { page } = view;
  await view.start('Options of a banner'); await page.evaluate(() => document.getElementById('before').focus()); await page.waitForTimeout(25); assert.equal(await view.seen('.rb-banner-options'), 1);
  // The button that opened a list closes it, also after keys were used there. Closed by the press already, it would open again with the click.
  for (const name of ['Modify options of Merge']) { const [, selector, , place, more] = popups.find(row => row[0] === name); await view.start(name, false, more); await view.press('ArrowDown'); await page.click(`.${place}`); assert.equal(await view.seen(selector), 0, name); }
});

test('a list of a modal dialog lets no more keys out to the window behind it than the dialog does', options, async t => {
  const view = await open(t), { page } = view; await page.evaluate(() => { made.keepDialogFocus(host.root); window.heard = []; window.addEventListener('keydown', event => { if (!['Alt', 'Control'].includes(event.key)) heard.push(event.key); }); });
  for (const name of ['Modify options of Merge', 'SQL dialect of a file', 'Add Run Options']) await t.test(name, async () => {
    const [, selector, , place, more] = popups.find(row => row[0] === name); await view.start(name, false, more); await page.evaluate(() => { heard.length = 0; });
    await view.press('Alt+1', 'Control+j', 'F6'); assert.deepEqual([await page.evaluate(() => heard), await view.seen(selector), await view.holds(selector)], [[], 1, true]);
    await view.press('Escape'); assert.deepEqual([await view.seen(selector), await page.evaluate(place => document.activeElement.classList.contains(place), place), await view.seen('[aria-modal="true"]')], [0, true, 1]);
  });
  // Without a dialog they go on, as does what stood there before one opened.
  await view.start('Setup SDK'); await view.press('Alt+1'); assert.equal((await page.evaluate(() => heard)).at(-1), '1'); assert.equal(await view.seen('.rb-sdk-popup'), 0);
});

// A place of a popup that takes no focus: its title, its edge, a line between two rows.
const plain = (page, selector) => page.evaluate(selector => {
  const box = document.querySelector(selector), { left, right, top, bottom, width } = box.getBoundingClientRect(), taken = 'button,input,textarea,label,select,a,[role=option],[role=button],[role=treeitem],[role=menuitem],[role=checkbox],.rb-run-popup-row,.rb-gitw-row';
  for (let y = top + 3; y < bottom - 2; y += 4) for (const x of [left + 8, left + width / 2, right - 10]) { const at = document.elementFromPoint(x, y); let own = at; if (!at || !box.contains(at) || at.closest(taken)) continue; while (own && own.tabIndex < 0) own = own.parentElement; if (!own) return { x, y }; }
}, selector);
test('a press on the title of a popup leaves the keys to it: Escape and Alt+1 close it', options, async t => {
  const view = await open(t), { page } = view;
  for (const name of ['Go to Implementation(s)', 'Mnemonic bookmark', 'Switcher', 'File Path', 'New', 'Unwrap/Remove…', 'Recent Find Usages', 'Git Branches', 'Select Branch to Compare']) await t.test(name, async () => {
    const [, selector, isKept, , more] = popups.find(row => row[0] === name), press = async () => { await view.start(name, isKept, more); const at = await plain(page, selector); assert.ok(at, 'it has such a place'); await page.mouse.click(at.x, at.y); await page.waitForFunction(selector => document.querySelector(selector)?.contains(document.activeElement), selector); };
    await press(); await view.press('Escape'); await view.gone(selector); assert.equal(await view.seen(selector), 0); await press(); await view.press('Alt+1'); await view.gone(selector); assert.deepEqual([await view.seen(selector), await view.focused()], [0, 'tool']);
  });
});

test('a press in the page of a tool window ends a popup, and a focus that a program gives to that page does not', options, async t => {
  const view = await open(t), { page } = view, frame = await page.locator('#frame').boundingBox(), at = [frame.x + frame.width - 20, frame.y + 20];
  for (const name of ['Go to Implementation(s)', 'Show Usages', 'Options of a banner', 'New', 'Quick Definition', 'Unwrap/Remove…', 'Git Branches']) await t.test(name, async () => {
    const [, selector, isKept, , more] = popups.find(row => row[0] === name); await page.mouse.move(2, 2); await view.start(name, isKept, more); await page.mouse.click(...at); await view.gone(selector); assert.deepEqual([await view.seen(selector), await view.focused()], [0, 'frame']);
  });
  await page.mouse.move(2, 2); await view.start('Options of a banner'); await page.evaluate(() => document.getElementById('frame').contentWindow.focus()); await page.waitForTimeout(60); assert.deepEqual([await view.seen('.rb-banner-options'), await view.focused()], [1, 'frame']);
  // Another application in front takes the focus from the whole window. The popup is still there afterwards.
  await view.start('Go to Implementation(s)'); await page.evaluate(() => { document.hasFocus = () => false; document.activeElement.blur(); }); await page.waitForTimeout(60); assert.equal(await view.seen('.rb-vision-choose'), 1); await page.evaluate(() => { delete document.hasFocus; });
});

test('Escape closes the list of statements from the button and the check box below it too', options, async t => {
  const view = await open(t), { page } = view;
  for (const name of ['Surround With', 'Unwrap/Remove…']) await t.test(name, async () => {
    const parts = '.rb-sql-statement-chooser :is(button, input)', start = () => view.start(name, true); await start(); const count = await page.locator(parts).count();
    for (let at = 0; at < count; at++) { if (at) await start(); await page.locator(parts).nth(at).focus(); await view.press('Escape'); assert.deepEqual([await view.seen('.rb-sql-statement-chooser'), await view.answer()], [0, 'nothing']); }
  });
});

test('Escape in the row of a narrow toolbar leaves the focus on the button that showed it', options, async t => {
  const view = await open(t), [name, selector, , , more] = popups.at(-1), place = 'rb-sql-console-more'; await view.start(name, false, more); await view.press('Escape'); assert.equal(await view.seen(selector), 0);
  assert.equal(await view.page.evaluate(place => document.activeElement.classList.contains(place), place), true);
});

test('a press on the empty part of a dialog closes the list of Modify options and leads back to its link', options, async t => {
  const view = await open(t), { page } = view, [name, selector, , place, more] = popups.find(row => row[0] === 'Modify options of Merge'); await page.evaluate(() => { made.keepDialogFocus(host.root); }); await view.start(name, false, more); await page.mouse.click(985, 745);
  assert.deepEqual([await view.seen(selector), await page.evaluate(place => document.activeElement.classList.contains(place), place), await view.answer()], [0, true, 'waiting']);
});

test('the menu under Add of a DDL data source goes with a press anywhere, and Escape leads back to the button', options, async t => {
  const view = await open(t), { page } = view, name = 'Add of a DDL data source', [, selector, isKept, , more] = popups.find(row => row[0] === name), isBack = () => page.evaluate(() => document.activeElement.classList.contains('rb-dds-adds'));
  await view.start(name, isKept, more); await page.mouse.click(985, 745); assert.equal(await view.seen(selector), 0);
  await view.start(name, isKept, more); await view.press('Escape'); assert.deepEqual([await view.seen(selector), await isBack()], [0, true]);
  // The button itself still opens and closes it.
  await page.click('.rb-dds-adds'); assert.equal(await view.seen(selector), 1); await page.click('.rb-dds-adds'); assert.equal(await view.seen(selector), 0);
});

test('a popup in a window of its own ends there too', options, async t => {
  const view = await open(t), { page } = view, frame = page.frames()[1];
  for (const [name, selector] of [['list', '.rb-vision-choose'], ['filter', '.rb-db-filter'], ['menu', '.rb-tool-window-context-menu']]) await t.test(name, async () => {
    await page.evaluate(name => {
      const { contentDocument: document, contentWindow: window } = document_(); document.body.replaceChildren(); const root = document.createElement('div'), before = document.createElement('button'), tool = document.createElement('input'); before.id = 'before'; tool.id = 'tool'; root.append(before, tool); document.body.append(root); before.focus();
      window.onkeydown = event => { if (event.altKey && event.key === '1') tool.focus(); };
      if (name === 'list') void made.showTargetList(root, { left: 10, bottom: 10 }, { title: 'Implementations', rows: [{ label: 'one' }] }); else if (name === 'filter') made.showKindFilter(root, { x: 10, y: 10 }, [{ kind: 'table', label: 'Tables', shown: true }], () => undefined); else made.showRecordedMenu(root, { x: 10, y: 10 }, 'Options', [{ title: 'Hide', run() {} }]);
      function document_() { return globalThis.document.getElementById('frame'); }
    }, name);
    assert.equal(await frame.locator(selector).count(), 1); await view.press('Alt+1'); assert.deepEqual([await frame.locator(selector).count(), await frame.evaluate(() => document.activeElement.id)], [0, 'tool']);
  });
});

test('Find in Files ends when a key leads out of its preview, and a pinned one stays', options, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close()); const page = await browser.newPage();
  const view = await openFind(page, { files: { 'src/One.java': 'class One {}\n' }, answers: { 'rocketbrain.project.findModules': [], 'rocketbrain.project.findScopes': [], 'rocketbrain.project.findGroups': {} } }), dialog = page.locator('.rb-fd');
  await page.evaluate(() => { const tool = document.createElement('input'); tool.id = 'tool'; document.querySelector('.monaco-workbench').append(tool); window.addEventListener('keydown', event => { if (event.altKey && event.key === '1') tool.focus(); }); });
  const start = async () => { await page.focus('.monaco-list'); await view.run('findInFilesDialog'); await page.getByRole('textbox', { name: 'Search', exact: true }).fill('one'); await page.waitForTimeout(260); await page.evaluate(() => { const field = document.createElement('textarea'); document.querySelector('.rb-fd-preview').append(field); field.focus(); }); };
  await start(); await page.keyboard.press('Alt+1'); await page.waitForTimeout(25); assert.deepEqual([await dialog.count(), await page.evaluate(() => document.activeElement.id)], [0, 'tool']);
  await start(); await page.click('.rb-fd [aria-label="Pin Window"]'); await page.focus('.rb-fd-preview textarea'); await page.keyboard.press('Alt+1'); await page.waitForTimeout(25); assert.deepEqual([await dialog.count(), await page.evaluate(() => document.activeElement.id)], [1, 'tool']);
});
