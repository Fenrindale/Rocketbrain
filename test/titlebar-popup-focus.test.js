'use strict';

// What becomes of the popups of the title bar (desktop/workbench/rocketbrainTitlebar.ts) and of the debugger (rocketbrainDebugDialogs.ts) when a key takes
// the focus out of them, as Alt+1 does: they end, choose nothing, and take the layer that covers the window with them. The class of the title bar is
// the real one here, in a browser. Its services answer only what the popups ask.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), options = { skip: runtime.skip }, workbench = path.join(__dirname, '..', 'desktop', 'workbench'), css = fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8');
// Code OSS: a name that is always the same thing, may be called, and does nothing. The page says which commands there are.
const codeOss = `const kept = globalThis.codeNames ??= new Map(), any = name => { if (!kept.has(name)) kept.set(name, new Proxy(function () {}, { get: (target, key) => key === 'prototype' ? target.prototype : key === Symbol.toPrimitive ? () => name : key === 'then' || typeof key === 'symbol' ? undefined : any(name + '.' + key),
  set: () => true, apply: (target, self, args) => args.length === 3 && typeof args[2] === 'number' ? undefined : any(name + '()'), construct: () => any('new ' + name) })); return kept.get(name); };
const known = name => new Proxy({ getCommand: id => globalThis.known?.[id] }, { get: (own, key) => own[key] ?? any(name + '.' + String(key)) });
module.exports = Object.assign(Object.create(any('code')), { MenuRegistry: known('MenuRegistry'), CommandsRegistry: known('CommandsRegistry') });`;
let bundle;
const script = async () => bundle ??= (await esbuild.build({ stdin: { contents: `export { RocketbrainWorkbench } from './rocketbrainTitlebar'; export { gitDialog, keepDialogFocus } from './rocketbrainGitDialogs'; export { keepFocusAfterPopups, showRecordedMenu } from './rocketbrainToolWindowLayouts'; export { showNewListPopup } from './rocketbrainNewElement'; export { showDebugPointPopup, showSqlQuickEvaluate } from './rocketbrainDebugDialogs'; export { createDebugger } from ${JSON.stringify(path.join(__dirname, 'helpers', 'debug-window-debugger.js').replaceAll('\\', '/'))}; export { Parts, ViewContainerLocation } from '../code.js';`, resolveDir: workbench, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'made', platform: 'browser', logLevel: 'silent', tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } }, plugins: [{ name: 'code-oss', setup(build) {
    build.onResolve({ filter: /^(?:\.\.\/|\.\/(?:editor|parts\/.*)\.js$)/ }, args => ({ path: args.path, namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: codeOss, loader: 'js' }));
    build.onLoad({ filter: /rocketbrainTitlebar\.ts$/ }, args => ({ contents: `${fs.readFileSync(args.path, 'utf8')}\nexport { RocketbrainWorkbench };`, loader: 'ts' }));
  } }] })).outputFiles[0].text;

// The page: a toolbar with the button that opens the menus, a tree in the tool window at the left, the editor, a tool window that Alt+1 opens and one
// with a page of its own that Alt+6 opens. Ctrl+J opens a small window over all, Ctrl+K a real dialog, and Ctrl+I a window that takes
// the place of the open dialog before it takes the focus.
let shared; const browser = () => shared ??= runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); test.after(async () => { await (await shared)?.close(); });
async function open(t) {
  const page = await (await browser()).newPage({ viewport: { width: 1200, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.setContent(`<!doctype html><style>${css}body{margin:0;font:13px "Segoe UI"}.monaco-workbench{position:relative;height:800px}.place{position:absolute;box-sizing:border-box}</style><div class="monaco-workbench rb-workbench">
    <div class="place" style="left:0;top:0;width:1200px;height:30px"><button id="opener">opener</button></div>
    <div id="sidebar" class="place" style="left:0;top:40px;width:240px;height:700px"><button id="header" class="rb-tool-header-options">options</button><div class="rb-project-view-switcher"><button id="selector">Project</button><div class="tabs"><button id="tab">Project</button><button hidden>Packages</button></div><button id="more">more</button></div><div id="tree" class="pane-body" tabindex="0" style="height:500px">tree</div></div>
    <div id="editor" class="place monaco-editor" style="left:260px;top:40px;width:500px;height:300px"><textarea id="before"></textarea></div>
    <input id="tool" class="place" style="left:260px;top:700px;width:100px"><iframe id="frame" class="place" style="left:900px;top:560px;width:280px;height:160px" srcdoc="<input>"></iframe></div>`);
  await page.addScriptTag({ content: await script() });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), byId = id => document.getElementById(id), at = { x: 300, y: 160 }; window.calls = []; window.known = Object.fromEntries(['one', 'two', 'three'].map(id => [id, { id, title: `Do ${id}` }]));
    // What the popups only read, and what two of them say at their end.
    window.told = []; const end = (...args) => { window.told.push(args); };
    const reads = { 'rocketbrain.connections.homeState': () => ({ providers: ['MySQL', 'Oracle', 'MariaDB'].map(name => ({ name, available: true })) }), 'rocketbrain.project.optionState': () => ({ viewMode: 'project', groups: { behavior: [{ id: 'single', label: 'Open with Single Click', kind: 'checkbox', checked: false, enabled: true }], appearance: [], sortBy: [] } }),
      'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 's', rows: [{ id: 'echo', kind: 'configuration', label: 'Echo', description: '', detail: '' }], directories: [{ label: 'one', detail: 'D:/one', description: '', contextRoot: 'D:/one' }], defaultDirectory: 'D:/one' }), 'rocketbrain.searchEverywhere.closeSession': () => undefined, 'rocketbrain.project.previewDismissed': end };
    const usage = request => { if (request.action === 'hide') end(request); else window.calls.push([request.action]); };
    const context = window.context = { 'rocketbrain.workspaceMode': 'intellij', isWorkspaceTrusted: true, workspaceFolderCount: 1 }, parts = [byId('sidebar'), byId('editor')];
    const bench = window.bench = Object.assign(Object.create(made.RocketbrainWorkbench.prototype), { root, disposed: false, notifications: { error(error) { throw error; }, warn() {} }, firstRunComplete: true, quickLists: [{ id: 'mine', name: 'Mine', items: [{ command: 'one' }, { command: 'two' }, { separator: true }, { command: 'three' }] }],
      commands: { async executeCommand(id, ...args) { if (id === 'rocketbrain.java.usagePopupInput') return usage(...args); if (reads[id]) return reads[id](...args); window.calls.push([id, ...args]); return undefined; } }, context: { getContextKeyValue: key => context[key] }, configuration: { getValue: () => undefined, updateValue: async (...args) => { window.calls.push(args); } },
      layout: { getContainer: (_, part) => parts[part === made.Parts.SIDEBAR_PART ? 0 : 1], focusPart: () => byId('before').focus(), isVisible: () => true, getSideBarPosition: () => 0 }, editors: { activeTextEditorControl: { focus: () => byId('before').focus() }, openEditor: async place => { window.calls.push(['open', String(place.resource.path)]); } },
      views: { isViewContainerVisible: () => true, isViewVisible: () => true, getActiveViewWithId: () => null, getActiveViewPaneContainerWithId: () => ({ focus: () => byId('tree').focus() }) }, descriptors: { getViewContainerById: id => ({ id }), getViewContainerLocation: () => made.ViewContainerLocation.Sidebar, getViewContainerByViewId: () => null },
      extensions: { activateByEvent: async () => undefined }, workspaces: { getRecentlyOpened: async () => ({ workspaces: [] }) }, workspace: { getWorkspace: () => ({ folders: [] }), isInsideWorkspace: () => true }, toolbarButtons: new Map([['common', new Map([['Settings', byId('opener')]])]]),
      databaseTopTools: Object.assign(document.createElement('div'), { id: 'top' }), pinnedDatabaseTools: new Set(), projectScopes: [], projectViewId: 'project', toolWindowHeaderButtons: new Map(), toolWindowTargets: new Map([['workbench.view.extension.rocketbrain', { label: 'Project', kind: 'container' }]]), groupedTabs: new Map(), removedButtons: new Set(), apart: { isOpen: () => false, mode: () => 'dock-pinned', seats: () => [], frame: () => undefined }, projectTreeView: () => ({ container: byId('tree') }), places: { place: () => 'Left Top', viewOf: id => id }, toggleToolWindowNames: () => { window.calls.push(['names']); return true; }, toggleFocusViewMode: () => { window.calls.push(['view mode']); }, stretchTool: () => { window.calls.push(['stretch']); } });
    const host = { root, element: bench.element.bind(bench), get closeDialog() { return bench.closeDialog; }, set closeDialog(value) { bench.closeDialog = value; }, focusBack: previous => bench.focusBack(previous) };
    // The title bar has these two for its whole window.
    window.keepers = [made.keepFocusAfterPopups(root), made.keepDialogFocus(root)];
    const over = (name = 'rb-over') => { const had = document.activeElement, field = document.createElement('input'); field.className = name; field.addEventListener('keydown', key => { if (key.key === 'Escape') { field.remove(); had?.focus?.(); } }); root.append(field); field.focus(); };
    const dialog = window.dialog = (width = 300, height) => void made.gitDialog(host, { title: 'Push', width, height }, body => { const field = document.createElement('input'); body.append(field); return { focus: field, read: () => 'in' }; }), first = () => { const close = () => {}; host.closeDialog = close; over('rb-first'); host.closeDialog = undefined; };
    window.addEventListener('keydown', event => { if (event.altKey && event.key === '1') byId('tool').focus(); else if (event.altKey && event.key === '6') byId('frame').contentWindow.focus(); else if (event.ctrlKey && 'jki'.includes(event.key)) { event.preventDefault(); ({ j: over, k: dialog, i: first })[event.key](); } });
    const location = name => ({ resource: { path: `/one/${name}`, toString: () => name, fsPath: `D:/one/${name}` }, line: 1, column: 1, at: Date.now(), edited: false, preview: 'class One {}' }), rows = ['Find', 'Problems', 'Terminal'].map(label => ({ label, icon: 'search', run: () => { window.calls.push([label]); } }));
    bench.projectRecentPath = place => place.path; bench.tabName = place => place.path.slice(5);
    const git = () => { context.gitOpenRepositoryCount = 1; bench.openVcsOperationsPopup(); }, usages = (id = 1) => { bench.showJavaUsagesPopup({ id }); bench.javaUsagesPopup.update({ id, revision: 1, title: 'Usages of one', placeholder: 'Select a usage', busy: false, buttons: [{ id: 'scope', label: 'Change search scope', hidden: false }], items: ['One.java', 'Two.java'].map(label => ({ kind: 'usage', label, description: '1:1', detail: 'one' })) }); };
    window.openers = {
      'Gear menu': () => bench.showMainGearMenu(), 'Tool window bar': () => { bench.databaseTopTools.replaceChildren(byId('opener')); root.firstElementChild.append(bench.databaseTopTools); bench.showToolWindowBarMenu(bench.databaseTopTools, at); }, 'Tool window bar at the side': () => bench.showToolWindowBarMenu(byId('sidebar'), at),
      'More Tool Windows': () => bench.showMoreToolWindowList(byId('opener'), rows, true), 'Home recent menu': () => bench.showHomeRecentMenu(at, [{ label: 'Close All Tabs', run: () => { window.calls.push(['closed']); } }, { label: '-', run() {} }, { label: 'Again', run: () => bench.showHomeRecentMenu(at, [{ label: 'Back', run() {} }], byId('opener')) }], byId('opener')),
      'Project Space preview': () => { byId('tree').focus(); bench.showProjectSpacePreview({ key: 'k', token: 1, title: 'a.txt', text: 'one\ntwo' }); }, 'Java usages': () => usages(), 'Project views': () => bench.showProjectViewList(byId('selector')), 'Hidden tabs': () => bench.showProjectViewList(byId('more'), true),
      'Options of a tool window': () => bench.showToolWindowContextMenu(byId('header'), 'Project', 'workbench.view.extension.rocketbrain', 'container'), 'Menu of a tool window header': () => { byId('tree').focus(); bench.showToolWindowContextMenu(byId('header'), 'Project', 'workbench.view.extension.rocketbrain', 'container', at); },
      'All Data Sources': () => bench.openAllDataSourcesMenu(), 'Quick Switch Scheme': () => bench.openHomeQuickSwitchScheme(), 'Quick Switch View Mode': () => bench.openHomeViewModeSwitch(), 'Quick list': () => bench.openQuickList('rocketbrain.quickList.open.mine'),
      'Recent Locations of a project': () => bench.renderProjectRecentPopup([location('One.java'), location('Two.java')], false), 'Recent Files of the home page': () => bench.openHomeRecentPopup('files'), 'Recent Locations of the home page': () => bench.openHomeRecentPopup('locations'),
      'Git Operations': git, 'VCS Operations': () => { context.gitOpenRepositoryCount = 0; bench.openVcsOperationsPopup(); }, 'Run Anything': () => bench.openRunAnythingDialog(),
    };
    // The list New closes at any press beside it, also at one in a dialog over it.
    openers.New = () => void made.showNewListPopup(host, { title: 'New', rows: [{ id: 'file', label: 'File' }] });
    // The debugger has one breakpoint, and a host of its own beside the title bar.
    const maker = window.maker = made.createDebugger((...args) => { window.calls.push(args); }), before = () => byId('before').focus(), written = []; let isMenu; maker.point(12);
    const debugHost = { root, debug: maker.debug, get closeDialog() { return bench.closeDialog; }, set closeDialog(value) { bench.closeDialog = value; }, menu(point, label, entries) { isMenu?.(); isMenu = made.showRecordedMenu(root, point, label, entries); }, history(text) { if (text) written.unshift(text); return ['sum > 1', 'sum > 2']; }, say(error) { throw error; } };
    const points = { java: () => true, exceptions: () => ({ any: false, caught: true, uncaught: true, types: [], filter: '' }), keep() {}, option: () => false, locate: async () => undefined, preview: () => () => undefined };
    openers['Breakpoint'] = () => { window.point = made.showDebugPointPopup(debugHost, points, 'line-12', at, before); };
    openers['Quick Evaluate Expression'] = () => { window.shut = 0; window.quick = made.showSqlQuickEvaluate(root, { ...at, top: 140 }, { value: { type: 'text', text: 'long '.repeat(60) } }, { count: async () => 1, closed() { window.shut++; } }); };
    window.held = () => ['closeDialog', 'closeMainGearMenu', 'closeHomeRecentMenu', 'closeToolWindowMenu', 'closeProjectViewList', 'projectSpacePreview', 'javaUsagesPopup'].filter(name => bench[name]);
    window.tidy = () => { window.point?.close(); window.quick?.close(); for (const name of window.held()) if (typeof bench[name] === 'function') bench[name](); else bench[name].close(false); for (const left of root.querySelectorAll('.rb-over')) left.remove(); for (const name of ['closeDialog', 'closeMainGearMenu', 'closeHomeRecentMenu', 'closeToolWindowMenu', 'closeProjectViewList']) bench[name] = undefined; for (const left of [...root.children]) if (/^rb-/.test(left.className)) left.remove(); };
  });
  await page.waitForFunction(() => document.getElementById('frame').contentDocument?.querySelector('input'));
  const seen = selector => page.locator(selector).count(), focused = () => page.evaluate(() => { const now = document.activeElement; return now.id || now.className || now.tagName; });
  // What is put off to the next turn, as the look after a page in a frame, has happened then.
  const wait = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(() => setTimeout(done, 5), 5))));
  return { page, seen, focused, wait, calls: () => page.evaluate(() => calls), held: () => page.evaluate(() => held()),
    gone: selector => page.waitForFunction(selector => !document.querySelector(selector), selector, { timeout: 2000 }).catch(() => undefined),
    // Every layer of ours, so that one which stays over the window without its popup is seen too.
    layers: () => page.evaluate(() => [...document.querySelector('.monaco-workbench').children].filter(each => /^rb-/.test(each.className)).map(each => each.className)),
    holds: selector => page.evaluate(selector => document.querySelector(selector)?.contains(document.activeElement) === true, selector), press: async (...list) => { for (const key of list) await page.keyboard.press(key); await wait(); },
    start: async (name, selector, more) => { await page.evaluate(() => { tidy(); document.getElementById('before').focus(); calls.length = told.length = 0; }); await page.evaluate(name => openers[name](), name); await page.waitForSelector(selector); await wait(); await more?.(page); } };
}

// The popup, where Escape leads back to, and a place in it that takes no focus.
const popups = [
  ['Gear menu', '.rb-main-gear-menu', 'opener'], ['Tool window bar', '.rb-database-bar-context-menu', 'opener'], ['Tool window bar at the side', '.rb-side-bar-context-menu', 'before'], ['More Tool Windows', '.rb-more-tool-windows-menu', 'opener'], ['Home recent menu', '.rb-home-recent-menu', 'opener'],
  ['Project Space preview', '.rb-project-space-preview', 'tree', '.rb-project-space-title'], ['Java usages', '.rb-java-usages-popup', 'before', '.rb-java-usages-title'], ['Project views', '.rb-project-view-list', 'selector'], ['Hidden tabs', '.rb-project-view-hidden-list', 'more'],
  ['Options of a tool window', '.rb-tool-window-context-menu', 'header'], ['Menu of a tool window header', '.rb-tool-window-context-menu', 'tree'], ['All Data Sources', '.rb-datasources-provider-menu', 'before', '.rb-datasources-provider-group-title'],
  ['Quick Switch Scheme', '.rb-home-switch-popup', 'before', '.rb-home-switch-heading'], ['Quick Switch View Mode', '.rb-home-switch-popup', 'before', '.rb-home-switch-heading'], ['Quick list', '.rb-quick-list-popup', 'before', '.rb-quick-list-title'],
  ['Recent Locations of a project', '.rb-project-recent-locations', 'before', '.rb-home-recent-title'], ['Recent Files of the home page', '.rb-home-recent-files', 'before', '.rb-home-recent-title'], ['Recent Locations of the home page', '.rb-home-recent-locations', 'before', '.rb-home-recent-title'],
  ['Breakpoint', '.rb-dbgd-popup', 'before', '.rb-dbgd-title'], ['Git Operations', '.rb-git-operations-popup', 'before', '.rb-vcs-operations-title'], ['VCS Operations', '.rb-vcs-operations-popup', 'before', '.rb-vcs-operations-title'], ['Run Anything', '.rb-run-anything-dialog', 'before', '.rb-run-anything-heading strong'],
];

test('a key that takes the focus out of a popup of the title bar ends it with its layer, chooses nothing and keeps the focus', options, async t => {
  const view = await open(t);
  for (const [name, selector] of popups) for (const [key, place] of [['Alt+1', 'tool'], ['Alt+6', 'frame']]) await t.test(`${name}: ${key}`, async () => {
    await view.start(name, selector); assert.equal(await view.holds(selector), true, 'it has the focus'); await view.press(key); await view.gone(selector);
    assert.deepEqual([await view.layers(), await view.focused(), await view.calls(), await view.held()], [[], place, [], []]);
    assert.equal(await view.page.evaluate(() => told.length), ['Project Space preview', 'Java usages'].includes(name) ? 1 : 0, 'its owner hears of it once');
  });
});

test('Escape in a window that a key opened over a popup of the title bar leads back to where the popup was opened', options, async t => {
  const view = await open(t);
  for (const [name, selector, place] of popups) for (const [key, over] of [['Control+j', '.rb-over'], ['Control+k', '.rb-gitd'], ['Control+i', '.rb-first']]) await t.test(`${name}: ${over}`, async () => {
    await view.start(name, selector); await view.press(key); assert.deepEqual([await view.seen(selector), await view.holds(over)], [0, true]); assert.equal((await view.layers()).length, 1, 'only the window that the key opened');
    await view.press('Escape'); assert.deepEqual([await view.seen(over), await view.layers(), await view.calls()], [0, [], []]);
    // A dialog over a menu that had taken the focus from a tool window returns to the editor, as over every menu.
    assert.ok([place, ...over === '.rb-gitd' ? ['before'] : []].includes(await view.focused()), await view.focused()); assert.deepEqual(await view.held(), [], 'the next popup opens');
  });
});

test('Escape and a press beside a popup of the title bar close it and choose nothing', options, async t => {
  const view = await open(t), { page } = view;
  for (const [name, selector, place] of popups) await t.test(name, async () => {
    await view.start(name, selector); await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused(), await view.calls(), await view.held()], [[], place, [], []]);
    await view.start(name, selector); await page.mouse.click(1100, 450); await view.wait(); assert.deepEqual([await view.layers(), await view.calls(), await view.held()], [[], [], []]); assert.ok([place, 'before'].includes(await view.focused()), await view.focused());
  });
});

test('a dialog that opens by itself over a popup leaves the next popups free to open, whatever a press in it has closed', options, async t => {
  const view = await open(t), { page } = view, answer = name => page.locator('.rb-gitd button', { hasText: name }).click();
  for (const name of ['Cancel', 'OK']) await t.test(name, async () => {
    await view.start('New', '.rb-new-popup'); await page.evaluate(() => dialog(900, 700)); await view.wait(); assert.deepEqual([await view.seen('.rb-new-popup'), await view.holds('.rb-gitd')], [1, true], 'no key has ended the list');
    await answer(name); await view.wait(); assert.deepEqual([await view.layers(), await view.held()], [[], []]);
    await page.evaluate(() => openers.New()); await view.wait(); assert.equal(await view.holds('.rb-new-popup'), true);
  });
  await t.test('Escape leads back to the list', async () => {
    await view.start('New', '.rb-new-popup'); await page.evaluate(() => dialog(900, 700)); await view.wait(); await view.press('Escape'); assert.deepEqual([await view.holds('.rb-new-popup'), await view.held()], [true, ['closeDialog']]);
    await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused(), await view.held()], [[], 'before', []]);
  });
  await t.test('a dialog over a dialog that has drawn its rows again', async () => {
    await page.evaluate(() => { tidy(); document.getElementById('before').focus(); dialog(900, 700); dialog(); document.querySelector('.rb-gitd input').remove(); }); await view.press('Escape'); assert.deepEqual([await view.seen('.rb-gitd'), await view.held()], [1, ['closeDialog']], 'the first is still the open one');
    await answer('Cancel'); assert.deepEqual([await view.layers(), await view.held()], [[], []]);
  });
});

// A place of a popup that takes no focus: its title, its edge, a line between two rows.
const plain = (page, selector) => page.evaluate(selector => {
  const box = document.querySelector(selector), { left, right, top, bottom, width } = box.getBoundingClientRect(), taken = 'button,input,textarea,label,select,a,[role=option]';
  for (let y = top + 2; y < bottom - 1; y += 2) for (const x of [left + 2, left + width / 2, right - 3]) { const at = document.elementFromPoint(x, y); if (at && box.contains(at) && !at.closest(taken)) return { x, y }; }
}, selector);
test('a press on the title or on an empty place of a popup of the title bar leaves the keys in it', options, async t => {
  const view = await open(t), { page } = view;
  for (const [name, selector, place, title] of popups) await t.test(name, async () => {
    const press = async () => { await view.start(name, selector); if (title) await page.locator(`${selector} ${title}`).first().click(); else { const at = await plain(page, selector); assert.ok(at, 'it has such a place'); await page.mouse.click(at.x, at.y); } await view.wait(); assert.deepEqual([await view.seen(selector), await view.holds(selector), await view.calls()], [1, true, []]); };
    await press(); await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused()], [[], place]);
    await press(); await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await view.calls(), await view.held()], [[], 'tool', [], []]);
  });
});

test('a press in the page of a tool window ends a popup of the title bar that covers nothing', options, async t => {
  const view = await open(t), { page } = view;
  for (const [name, selector] of popups.filter(row => !/^(?:All|Quick|Recent|Git|VCS|Run)/u.test(row[0]))) await t.test(name, async () => {
    await page.mouse.move(2, 780); await view.start(name, selector); await page.mouse.click(1100, 680); await view.gone(selector); assert.deepEqual([await view.layers(), await view.focused(), await view.calls(), await view.held()], [[], 'frame', [], []]);
  });
});

// A submenu, a second list and the search field of a popup are parts of it. What leads into each, its selector, and what Escape closes there.
const keys = (...list) => async page => { for (const key of list) await page.keyboard.press(key); };
const parts = [
  ['Options of a tool window', '.rb-tool-window-context-menu', '.rb-tool-window-context-submenu:not([hidden])', async page => { await page.locator('.rb-tool-window-context-item').filter({ hasText: 'Resize' }).focus(); await page.keyboard.press('ArrowRight'); }, 'part'],
  ['Options of a tool window', '.rb-tool-window-context-menu', '.rb-project-option-submenu:not([hidden])', async page => { await page.locator('.rb-tool-window-context-item').filter({ hasText: 'Behavior' }).focus(); await page.keyboard.press('ArrowRight'); }, 'part'],
  ['Breakpoint', '.rb-dbgd-popup', '.rb-tool-window-context-menu', async page => { await page.focus('.rb-dbgd-popup [aria-label="Recent Expressions"]'); await page.keyboard.press('Enter'); }, 'part'], ['Breakpoint', '.rb-dbgd-popup', '.rb-dbgd-popup-foot', async page => { await page.focus('.rb-dbgd-popup-more'); }],
  ['All Data Sources', '.rb-datasources-provider-menu', '[aria-label="Other"].rb-datasources-provider-menu', keys('ArrowUp', 'ArrowDown', 'ArrowRight'), 'part'], ['Java usages', '.rb-java-usages-popup', '.rb-java-usages-filter', async page => { await page.focus('.rb-java-usages-filter'); }],
  ['Recent Locations of a project', '.rb-project-recent-locations', '.rb-home-recent-edited', async page => { await page.focus('.rb-home-recent-edited input'); await page.keyboard.press('Space'); }], ['Project Space preview', '.rb-project-space-preview', '.rb-project-space-header', keys('Shift+Tab')],
  ['VCS Operations', '.rb-vcs-operations-popup', '.rb-vcs-operations-list', keys('e', 'n', 'ArrowDown')], ['Run Anything', '.rb-run-anything-dialog', '.rb-run-anything-heading', async page => { await page.focus('.rb-run-anything-context'); }], ['Run Anything', '.rb-run-anything-dialog', '.rb-run-anything-results', keys('Tab')],
];
test('a part of a popup of the title bar does not end it, and a key that leads out of the part ends the whole', options, async t => {
  const view = await open(t);
  for (const [name, selector, own, more, closes] of parts) await t.test(`${name}: ${own}`, async () => {
    const inside = async () => assert.deepEqual([await view.seen(selector) > 0, await view.holds(own), await view.calls()], [true, true, []]);
    await view.start(name, selector, more); await view.wait(); await inside();
    if (closes) { await view.press('Escape'); assert.deepEqual([await view.seen(selector), await view.seen(own), await view.holds(selector)], [1, 0, true], 'Escape closes the part alone'); await more(view.page); await view.wait(); await inside(); }
    await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await view.calls(), await view.held()], [[], 'tool', [], []]);
    await view.start(name, selector, more); await view.press('Control+j'); assert.deepEqual([await view.layers(), await view.focused()], [['rb-over'], 'rb-over']); await view.press('Escape'); assert.equal(await view.focused(), popups.find(row => row[0] === name)[2]);
  });
  await t.test('Run Anything: Escape in the list of folders returns to the suggestions', async () => {
    const { page } = view; await view.start('Run Anything', '.rb-run-anything-dialog', async page => { await page.focus('.rb-run-anything-context'); await page.keyboard.press('Space'); }); await view.wait(); assert.equal(await page.locator('.rb-run-anything-kind').first().textContent(), 'Directory');
    await view.press('Escape'); assert.deepEqual([await page.locator('.rb-run-anything-kind').first().textContent(), await view.holds('.rb-run-anything-dialog')], ['Run', true]); await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused()], [[], 'tool']);
  });
});

test('a popup of the title bar that draws its rows again keeps the keys, and still ends with them', options, async t => {
  const view = await open(t), { page } = view;
  await t.test('Java usages', async () => {
    for (const first of [keys('ArrowDown'), async page => { await page.focus('.rb-java-usages-filter'); await page.keyboard.press('Enter'); }]) {
      await view.start('Java usages', '.rb-java-usages-popup', first); await page.evaluate(() => { calls.length = 0; bench.javaUsagesPopup.update({ id: 1, revision: 2, title: 'Usages', placeholder: '', busy: true, buttons: [], items: [] }); }); await view.wait(); assert.equal(await view.holds('.rb-java-usages-popup'), true);
      await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await view.held(), await page.evaluate(() => told.length)], [[], 'tool', [], 1]);
    }
  });
  await t.test('Options of a tool window', async () => {
    await view.start('Options of a tool window', '.rb-tool-window-context-menu', parts[1][3]); await view.press('Enter'); assert.deepEqual([(await view.calls()).map(([id]) => id), await view.layers()], [['rocketbrain.project.applyOption'], []], 'without an answer it closes');
    await page.evaluate(() => { const plain = bench.commands.executeCommand; bench.commands.executeCommand = async (id, request) => id === 'rocketbrain.project.applyOption' ? { viewMode: 'project', groups: { behavior: [{ id: 'single', label: 'Open with Single Click', kind: 'checkbox', checked: true, enabled: true }], appearance: [], sortBy: [] } } : plain(id, request); });
    await view.start('Options of a tool window', '.rb-tool-window-context-menu', parts[1][3]); await view.press('Enter'); assert.deepEqual([await page.evaluate(() => document.activeElement.getAttribute('aria-checked')), await view.holds('.rb-project-option-submenu:not([hidden])')], ['true', true]);
    await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await view.held()], [[], 'tool', []]);
  });
});

test('a row of a popup of the title bar runs once, also one that opens the next popup or a dialog', options, async t => {
  const view = await open(t), { page } = view, ids = async () => (await view.calls()).map(([id]) => id), at = name => popups.find(row => row[0] === name).slice(0, 2);
  // [popup, keys, what runs]. Alt, Ctrl and Meta with a number are for the window and not for a row.
  for (const [name, pressed, ran] of [['Quick list', ['Enter'], ['one']], ['Quick list', ['1'], ['two']], ['Quick list', ['ArrowDown', 'Enter'], ['two']], ['Quick list', ['Alt+2'], []], ['Quick list', ['Control+1'], []], ['Quick list', ['Meta+1'], []], ['Quick Switch View Mode', ['2'], ['view mode']],
    ['Quick Switch View Mode', ['Control+2'], []], ['Quick Switch View Mode', ['Meta+2'], []], ['Git Operations', ['1'], ['rocketbrain.vcs.commit.show']], ['Git Operations', ['Alt+3'], []], ['Run Anything', ['Enter'], ['rocketbrain.java.workbench.runAnythingExecute']], ['Gear menu', ['Enter'], ['rocketbrain.desktop.settingsDialog']]])
    await t.test(`${name}: ${pressed.join(' ')}`, async () => { await view.start(...at(name)); await view.press(...pressed); assert.deepEqual([await ids(), (await view.layers()).length], [ran, ran.length ? 0 : 1]); });
  await t.test('Quick Switch Scheme: the next list', async () => {
    const next = async () => { await view.start(...at('Quick Switch Scheme')); await view.press('Enter'); assert.deepEqual([await page.locator('.rb-home-switch-popup').getAttribute('aria-label'), await view.holds('.rb-home-switch-popup')], ['Quick Switch Theme', true]); };
    await next(); await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused(), await view.held()], [[], 'before', []]); await next(); await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await view.calls(), await view.held()], [[], 'tool', [], []]);
  });
  await t.test('Home recent menu: the next menu', async () => {
    const next = async () => { await view.start(...at('Home recent menu')); await view.press('ArrowDown', 'Enter'); assert.deepEqual([await page.locator('.rb-home-recent-menu').textContent(), await view.holds('.rb-home-recent-menu')], ['Back', true]); };
    await next(); await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused()], [[], 'opener']); await next(); await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await view.held()], [[], 'tool', []]);
  });
  await t.test('Project Space preview: Open in Editor', async () => {
    await view.start(...at('Project Space preview')); await page.focus('.rb-project-space-open'); await view.press('Enter'); assert.deepEqual([await ids(), await page.evaluate(() => told.length), await view.layers(), await view.focused()], [['rocketbrain.project.previewOpen'], 0, [], 'tree']);
  });
  await t.test('Options of a tool window: a row that opens a dialog', async () => {
    await page.evaluate(() => { bench.openProjectFileNestingDialog = () => { dialog(); }; }); await view.start(...at('Menu of a tool window header')); await page.locator('.rb-tool-window-context-item').filter({ hasText: 'Appearance' }).focus(); await view.press('ArrowRight', 'Enter');
    assert.deepEqual([await view.seen('.rb-tool-window-context-menu'), await view.holds('.rb-gitd')], [0, true]); await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused(), await view.held()], [[], 'tree', []]);
  });
});

test('what was typed into the popup of a breakpoint counts when a key leads out of it, and its dialog takes its place', options, async t => {
  const view = await open(t), { page } = view, start = more => view.start('Breakpoint', '.rb-dbgd-popup', more), type = keys('s', 'u', 'm');
  for (const [key, place] of [['Alt+1', 'tool'], ['Alt+6', 'frame'], ['Control+j', 'rb-over'], ['Escape', 'before']]) await t.test(key, async () => {
    await page.evaluate(() => { maker.debug.getModel().getBreakpoints()[0].condition = undefined; }); await start(type); await view.press(key); await view.gone('.rb-dbgd-popup'); assert.deepEqual([await view.seen('.rb-dbgd-popup'), await view.focused(), await view.calls()], [0, place, [['updateBreakpoint', 'line-12', { condition: 'sum' }]]]);
  });
  await t.test('More', async () => {
    await start(); await view.press('Control+Shift+F8'); assert.deepEqual([await view.seen('.rb-dbgd-popup'), await view.holds('.rb-dbgd-points')], [0, true]); await view.press('Escape'); assert.deepEqual([await view.layers(), await view.focused(), await view.held()], [[], 'before', []]);
  });
  await t.test('keys that move no focus', async () => { await start(); await view.press('Alt+Shift+F9', 'F7'); assert.equal(await view.holds('.rb-dbgd-popup'), true); });
});

test('the whole text of Quick Evaluate Expression goes with the focus, and its popup with it', options, async t => {
  const view = await open(t), { page } = view, shut = () => page.evaluate(() => window.shut), text = '.rb-qe-text', whole = page => page.click('text=… View'), start = () => view.start('Quick Evaluate Expression', '.rb-qe', whole);
  for (const [key, place] of [['Alt+1', 'tool'], ['Alt+6', 'frame']]) await t.test(key, async () => { await start(); assert.equal(await view.holds(text), true); await view.press(key); await view.gone(text); assert.deepEqual([await view.layers(), await view.focused(), await shut()], [[], place, 1]); });
  await t.test('a key in the editor ends the popup alone', async () => { await view.start('Quick Evaluate Expression', '.rb-qe'); await view.press('Alt+1'); assert.deepEqual([await view.layers(), await view.focused(), await shut()], [[], 'tool', 1]); });
  await t.test('a window over it', async () => {
    // Asked for twice, the second text takes the place of the first.
    for (const again of [false, true]) { await start(); if (again) await whole(page); assert.deepEqual([await view.seen(text), await view.holds(text)], [1, true]); await view.press('Control+j'); assert.deepEqual([await view.layers(), await shut()], [['rb-over'], 1]); await view.press('Escape'); assert.equal(await view.focused(), 'before'); }
  });
  await t.test('Escape and a press beside', async () => {
    for (const again of [true, false]) { await start(); if (again) await whole(page); await view.press('Escape'); assert.deepEqual([await view.seen(text), await view.seen('.rb-qe'), await view.focused(), await shut()], [0, 1, 'before', 0]); }
    await view.press('Escape'); assert.deepEqual([await view.layers(), await shut()], [[], 1]);
    await start(); await page.mouse.click(1100, 450); await view.wait(); assert.deepEqual([await view.layers(), await view.focused(), await shut()], [[], 'before', 1]);
  });
  await t.test('a press in the page of a tool window', async () => { await page.mouse.move(2, 780); await start(); await page.mouse.click(1100, 680); await view.gone('.rb-qe'); assert.deepEqual([await view.layers(), await view.focused(), await shut()], [[], 'frame', 1]); });
  await t.test('a press on its edge', async () => { await start(); const box = await page.locator('.rb-qe').boundingBox(); await page.mouse.click(box.x + 3, box.y + 3); await view.wait(); assert.deepEqual([await view.seen(text), await view.seen('.rb-qe')], [1, 1]); await view.press('Escape'); assert.deepEqual([await view.seen(text), await view.seen('.rb-qe')], [0, 1]); await view.press('Escape'); assert.equal((await view.layers()).length, 0); });
});
