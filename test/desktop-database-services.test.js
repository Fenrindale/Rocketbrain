'use strict';

// The Services window of the Database mode (desktop/workbench/rocketbrainDatabaseServices.ts) on a page of its own. What the original shows is
// written down in docs/desktop-05880-services.md.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 }, workbench = path.join(__dirname, '..', 'desktop', 'workbench');
let bundle;
const bundled = () => bundle ??= esbuild.buildSync({ stdin: { contents: `export * from './rocketbrainDatabaseServices'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';`, resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'dbs', platform: 'browser', logLevel: 'silent' }).outputFiles[0].text;

const idle = { cancel: 'No statement runs in this session.', commit: 'There is no open transaction.', rollback: 'There is no open transaction.' };
const client = (id, name = id, more = {}) => ({ id, kind: 'console', name, uri: `file:///${id}.sql`, ...more });
const session = (id, clients, more = {}) => ({ id, sourceId: 'pg', name: clients[0]?.name ?? id, kind: 'dedicated', connected: true, busy: false, manual: false, inTransaction: false, off: idle, clients, ...more });
const source = (id, name, sessions) => ({ id, name, engine: 'postgresql', info: [{ name: 'Dialect', value: 'PostgreSQL' }], sessions: sessions.map(item => ({ ...item, sourceId: id })) });
const usual = () => ({ resultsIn: 'databaseOutput', front: undefined, sources: [source('my', 'live.mysql', [session('m1', [client('mc', 'console', { time: '77 ms' })], { time: '77 ms' })]),
  source('pg', 'live.pg', [session('p2', [client('book', 'book', { kind: 'table', uri: undefined, resultId: 4 })]), session('p1', [client('c0', 'console'), client('c1', 'console_1')])])] });

async function withWindow({ state = usual(), kept = null } = {}, run) {
  const app = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await app.newPage(), errors = [], calls = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    await page.exposeFunction('outside', (...args) => { calls.push(args); });
    const css = ['test/helpers/webview-palette.css', 'desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8')).join('\n');
    await page.setViewportSize({ width: 1300, height: 420 });
    await page.setContent(`<!doctype html><style>${css}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh}.codicon{display:inline-block;width:16px;height:16px}.title{display:flex;height:40px}.pane-body{height:380px;display:flex}.pane-body>.rb-gitw{flex:1;display:flex;min-width:0}</style>
      <div class="monaco-workbench rb-workbench vs-dark"><div class="part"><div class="composite title"><div class="title-label">Services</div><button class="options">o</button></div><div class="pane"><div class="pane-body"></div></div></div></div>`);
    await page.addScriptTag({ content: bundled() });
    await page.evaluate(({ state, kept }) => {
      const root = document.querySelector('.monaco-workbench'), commands = {}; let stored = kept, closeMenu;
      Object.assign(window, { answers: {}, beside: false, hidden: 0, commands, store: () => JSON.parse(stored ?? '{}').shop });
      const made = dbs.connectDatabaseServices({ root, closeDialog: undefined, menu(point, label, entries) { closeMenu?.(); closeMenu = dbs.showRecordedMenu(root, point, label, entries); }, pickFile: async () => undefined, pickFolder: async () => undefined,
        run: async (command, ...args) => { await window.outside(command, ...args); return window.answers[args[0]?.do]; }, say: error => window.outside('say', String(error)), read: () => stored, write: value => { stored = value; }, workspace: () => 'shop',
        // Code OSS says at once that a view came or went, and the headers are drawn anew before this answers.
        results: (shown, tree) => { const isNew = window.beside !== shown; window.beside = shown; window.wide = tree.width; if (isNew) window.made?.update(document.querySelector('.options'), true); return shown; }, hide: () => { window.hidden++; }, command(id, run) { commands[id.split('.').at(-1)] = run; return { dispose() {} }; }, pane: () => document.querySelector('.pane') });
      made.update(document.querySelector('.options'), true); window.made = made; window.commands.update(state);
    }, { state, kept });
    const texts = selector => page.$$eval(selector, items => items.filter(item => item.getClientRects().length).map(item => item.textContent.trim()));
    const tree = () => page.$$eval('.rb-dbs-column .rb-gitw-row', items => items.map(item => `${'  '.repeat(Number(item.getAttribute('aria-level')) - 1)}${[...item.querySelectorAll('.rb-gitw-text, .rb-gitw-detail')].map(part => part.textContent).join(' ')}`));
    const rowOf = text => page.locator('.rb-dbs-column .rb-gitw-row').filter({ has: page.locator(`.rb-gitw-text > span:text-is("${text}")`) }), pick = (text, nth = 0) => rowOf(text).nth(nth).click();
    const chosen = () => texts('.rb-dbs-column [aria-selected="true"] .rb-gitw-text'), update = next => page.evaluate(next => commands.update(next), next), settle = () => page.waitForTimeout(60);
    const menu = () => page.$$eval('.rb-tool-window-context-menu > :is(button, hr, .rb-tool-window-context-caption)', items => items.map(item => item.tagName === 'HR' ? '|' : `${item.disabled ? '~' : ''}${item.textContent}`));
    const context = async (text, nth = 0) => { await rowOf(text).nth(nth).click({ button: 'right' }); const rows = await menu(); return rows; };
    const buttons = selector => page.$$eval(`${selector} > *`, items => items.map(item => item.tagName !== 'BUTTON' ? '|' : `${item.disabled ? '~' : ''}${item.getAttribute('aria-label')}`));
    const did = name => calls.filter(([command, request]) => command === 'rocketbrain.dbServices.window' && request.do === name).map(([, { do: _do, ...rest }]) => rest);
    await run({ page, calls, texts, tree, pick, rowOf, chosen, update, settle, menu, context, buttons, did });
    assert.deepEqual(errors, []); assert.deepEqual(calls.filter(([name]) => name === 'say'), []);
  } finally { await app.close(); }
}

test('sources, their sessions and the clients of these, with the time of the last statement', browser, () => withWindow({}, async ({ page, tree, texts, pick, buttons }) => {
  assert.deepEqual(await tree(), ['Database', '  live.mysql', '    console 77 ms', '      console 77 ms', '  live.pg', '    book', '      book', '    console', '      console', '      console_1']);
  assert.equal(await page.locator('.rb-dbs-column .rb-dbg-live').count(), 7, 'every session and client is connected');
  assert.deepEqual(await texts('.rb-dbs-right'), ['Choose a service to see its details']);
  await pick('Database'); assert.equal(await page.isVisible('.rb-dbs-strip'), false);
  await pick('live.pg'); assert.deepEqual([await buttons('.rb-dbs-strip'), await texts('.rb-dbs-info > *')], [['Jump to Query Console…', 'Data Sources…', 'Deactivate'], ['Dialect:', 'PostgreSQL']]);
  await pick('console'); assert.deepEqual(await buttons('.rb-dbs-strip'), ['Tx: Auto', '|', '~Cancel Running Statements', '|', 'Rename Session', 'Close Session']);
  await pick('console', 1); assert.deepEqual(await buttons('.rb-dbs-strip'), ['Tx: Auto', '|', '~Cancel Running Statements']);
}));

test('the menus have the rows of the original, and a row that is off says why', browser, () => withWindow({}, async ({ page, context }) => {
  const tabs = ['Open in New Tab', 'Open Each in New Tab', 'Open Each Type in New Tab', '~Open in Separate Tool Window'];
  assert.deepEqual(await context('Database'), tabs); await page.keyboard.press('Escape');
  assert.deepEqual(await context('live.pg'), ['Jump to Query Console…', 'Properties', 'Deactivate', '|', 'Close All Sessions', '|', ...tabs, '|', 'Delete…']); await page.keyboard.press('Escape');
  assert.deepEqual(await context('console'), ['Tx Mode (Auto)', '|', '~Cancel Running Statements', '|', 'Rename Session', 'Close Session', '|', ...tabs, '|', 'Delete…']);
  assert.equal(await page.getAttribute('button:text-is("Cancel Running Statements")', 'title'), 'No statement runs in this session.'); await page.keyboard.press('Escape');
  assert.deepEqual(await context('console_1'), ['Tx Mode (Auto)', '|', '~Cancel Running Statements', '|', 'Switch Session', '|', ...tabs, '|', 'Delete…', '|', 'Jump to Source']);
}));

test('while a statement runs its time counts, and what would disturb it is off', browser, () => withWindow({}, async ({ page, tree, update, context, chosen, did }) => {
  const state = usual(), since = new Date(Date.now() - 3200).toISOString(), off = Object.fromEntries(['mode', 'commit', 'rollback', 'close', 'switch', 'delete'].map(name => [name, 'A statement runs in this session.']));
  Object.assign(state.sources[1].sessions[1], { busy: true, since, off }); state.sources[1].sessions[1].clients[1].since = since;
  await update(state); assert.deepEqual([(await tree())[9], await chosen()], ['      console_1 3 s', ['console_1']], 'the client whose statement started is chosen');
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitw-detail')].some(item => item.textContent === '4 s'));
  const rows = await context('console_1'); assert.ok(rows.includes('~Tx Mode (Auto)') && rows.includes('~Switch Session') && rows.includes('Cancel Running Statements') && !rows.includes('Delete…'));
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+F2'); assert.deepEqual(did('cancel'), [{ sessionId: 'p1' }]);
}));

test('a manual transaction has Commit and Roll back, in the menu, at the side and by its key', browser, () => withWindow({}, async ({ page, update, pick, buttons, context, did }) => {
  const state = usual(); Object.assign(state.sources[1].sessions[1], { manual: true, inTransaction: true, off: { cancel: idle.cancel, mode: 'Commit or roll back the open transaction first.', switch: 'Commit or roll back the open transaction first.' } });
  await update(state); await pick('console', 2); assert.deepEqual(await buttons('.rb-dbs-strip'), ['~Tx: Manual', 'Commit', 'Roll back', '|', '~Cancel Running Statements', '|', 'Rename Session', 'Close Session']);
  assert.deepEqual((await context('console', 2)).slice(0, 4), ['~Tx Mode (Manual)', 'Commit', 'Roll back', '|']); await page.click('.rb-tool-window-context-menu >> text="Roll back"');
  await page.keyboard.press('Control+Alt+Shift+Enter'); assert.deepEqual(did('end'), [{ sessionId: 'p1', how: 'rollback' }, { sessionId: 'p1', how: 'commit' }]);
  await page.keyboard.press('Delete'); assert.match(await page.textContent('.rb-dialog'), /not committed will be rolled back/); await page.click('.rb-dialog button:text-is("Keep Open")'); assert.deepEqual(did('close'), []);
  await page.keyboard.press('Delete'); await page.click('.rb-dialog button:text-is("Close Session")'); assert.deepEqual(did('close'), [{ sessionId: 'p1', isAgreed: true }]);
}));

test('F4 and a double click open the editor, Enter does nothing, Escape goes to the editor', browser, () => withWindow({}, async ({ page, calls, pick, rowOf, did }) => {
  await pick('console_1'); await page.keyboard.press('Enter'); assert.deepEqual(did('open'), []); await page.keyboard.press('F4'); await rowOf('book').nth(1).dblclick();
  assert.deepEqual(did('open'), [{ sessionId: 'p1', clientId: 'c1' }, { sessionId: 'p2', clientId: 'book' }]);
  await page.keyboard.press('Escape'); assert.equal(calls.at(-1)[0], 'workbench.action.focusActiveEditorGroup');
  await page.evaluate(() => made.choose('single')); await pick('console_1'); assert.equal(did('open').length, 3); assert.equal(await page.evaluate(() => store().single), true);
}));

test('a row that goes away while it is chosen leaves its place to the one above it', browser, () => withWindow({}, async ({ page, update, pick, chosen, texts }) => {
  await pick('console_1'); let state = usual(); state.sources[1].sessions.splice(1, 1); await update(state); assert.deepEqual([await chosen(), await texts('.rb-dbs-info > dt')], [['live.pg'], ['Dialect:']]);
  state = usual(); state.sources.splice(1, 1); await update(state); assert.deepEqual(await chosen(), ['Database']); assert.equal(await page.evaluate(() => hidden), 0);
  await update({ resultsIn: 'databaseOutput', sources: [] }); await page.waitForFunction(() => window.hidden === 1); assert.deepEqual([await page.evaluate(() => hidden), await page.isVisible('.rb-svc-blank'), await texts('.rb-dbs-right')], [1, true, ['Choose a service to see its details']]);
}));

test('the output of a session and of one client, with its buttons only for the session', browser, () => withWindow({}, async ({ page, calls, pick, texts, buttons, did }) => {
  const entry = { id: '1', timestamp: '2027-01-01T00:00:00.000Z', finishedAt: '2027-01-01T00:00:01.000Z', status: 'done', message: '2 rows retrieved', prompt: 'public', sql: 'select *\nfrom shelf', connected: true };
  await pick('console', 2); await page.evaluate(entry => commands.lines({ sessionId: 'p1', timestamps: false, softWrap: false, entries: [entry, { ...entry, id: '2', connected: false, status: 'error', message: 'no such table' }] }), entry);
  assert.deepEqual((await texts('.rb-dbs-log > li'))[0], 'Connectedpublic> select *\n  from shelf2 rows retrieved'); assert.equal(await page.locator('.rb-dbs-failed').count(), 1);
  assert.deepEqual(await buttons('.rb-dbs-tools'), ['Soft-Wrap', 'Scroll to End', 'Print…', 'Clear All']); await page.click('[aria-label="Soft-Wrap"]'); assert.equal(await page.locator('.rb-dbs-wrap').count(), 1);
  await page.click('[aria-label="Print…"]'); assert.deepEqual(calls.filter(([command]) => command === 'rocketbrain.desktop.print').map(([, given]) => given), [{ name: 'Session output', text: 'Connected\npublic> select *\n  from shelf\n2 rows retrieved\npublic> select *\n  from shelf\nno such table' }]);
  await page.click('[aria-label="Clear All"]'); assert.deepEqual(did('clear'), [{ sessionId: 'p1' }]);
  await pick('console_1'); assert.deepEqual([did('watch').at(-1), await page.isVisible('.rb-dbs-tools'), await texts('.rb-dbs-log > li')], [{ sessionId: 'p1', clientId: 'c1' }, false, []], 'the lines of the other row are not shown for this one');
}));

test('with the results in Services a client stands for its session, and the results view beside it', browser, () => withWindow({ state: { ...usual(), resultsIn: 'services' } }, async ({ page, tree, pick, did, chosen, update }) => {
  assert.deepEqual((await tree()).slice(1), ['  live.mysql', '    console 77 ms', '  live.pg', '    book', '    console', '      console', '      console_1']);
  await pick('console_1'); assert.deepEqual([await page.evaluate(() => beside), await page.isVisible('.rb-dbs-right'), did('show')], [true, false, [{ sessionId: 'p1', clientId: 'c1' }]]);
  await pick('live.pg'); assert.deepEqual([await page.evaluate(() => beside), await page.isVisible('.rb-dbs-right')], [false, true]);
  await page.evaluate(() => made.client()); assert.deepEqual([await chosen(), await page.evaluate(() => beside)], [['console'], true], 'the button of Database Output asks for the results');
  await update({ ...usual(), resultsIn: 'services', reveal: { sessionId: 'p1', clientId: 'c0' } }); assert.deepEqual(did('show').at(-1), { sessionId: 'p1', clientId: 'c0' });
}));

test('a session that gives way to another at once does not hide the window', browser, () => withWindow({}, async ({ page, update, chosen, pick }) => {
  await pick('console_1'); await update({ resultsIn: 'databaseOutput', sources: [] }); await update(usual()); await page.waitForTimeout(400);
  assert.deepEqual([await page.evaluate(() => hidden), (await chosen()).length], [0, 1]);
}));

test('a row opens in a tab, leaves the tree, and comes back with the tab closed', browser, () => withWindow({}, async ({ page, tree, texts, context }) => {
  await context('live.mysql'); await page.click('text="Open in New Tab"'); assert.deepEqual([await texts('.rb-terminal-tab'), await tree()], [['All Services', 'live.mysql'], ['console 77 ms', '  console 77 ms']]);
  assert.ok(!(await context('console')).includes('Open Each Type in New Tab')); await page.keyboard.press('Escape');
  await page.click('.rb-terminal-tab:has-text("All Services")'); assert.ok(!(await tree()).join().includes('live.mysql'));
  await context('live.pg'); await page.click('text="Open in New Tab"'); assert.deepEqual(await texts('.rb-terminal-tab'), ['live.mysql', 'live.pg'], 'All Services is empty and has no tab');
  for (const name of ['live.pg', 'live.mysql']) { await page.hover(`.rb-terminal-tab:has-text("${name}")`); await page.click(`[aria-label="Close ${name}"]`); }
  assert.deepEqual([await texts('.rb-terminal-tab'), (await tree()).length], [[], 10]);
}));

test('Tx Mode, Switch Session, Rename Session and Delete… of a client ask as the original does', browser, () => withWindow({}, async ({ page, context, menu, did, settle }) => {
  await page.evaluate(() => { answers.isolation = { observed: { id: 1 }, current: 'READ COMMITTED', levels: [{ level: 'READ COMMITTED', title: 'Read Committed' }, { level: 'SERIALIZABLE', title: 'Serializable' }] }; });
  await context('console_1'); await page.click('text="Tx Mode (Auto)"'); await settle(); assert.deepEqual(await menu(), ['Transaction Mode', 'Auto', 'Manual', 'Transaction Isolation', 'Read Committed', 'Serializable']);
  await page.click('.rb-tool-window-context-menu >> text="Serializable"'); assert.deepEqual(did('setIsolation'), [{ sessionId: 'p1', level: 'SERIALIZABLE', observed: { id: 1 } }]);
  await context('console_1'); await page.click('text="Switch Session"'); await settle(); assert.deepEqual(await menu(), ['New Session', '|', 'book']); await page.click('text="New Session"'); assert.deepEqual(did('move'), [{ sessionId: 'p1', clientId: 'c1' }]);
  await context('console', 2); await page.click('text="Rename Session"'); assert.equal(await page.isDisabled('.rb-dialog button:text-is("OK")'), true); await page.keyboard.type('loads'); await page.keyboard.press('Enter'); await settle(); assert.deepEqual(did('rename'), [{ sessionId: 'p1', name: 'loads' }]);
  await context('console_1'); await page.click('text="Delete…"'); assert.match(await page.textContent('.rb-dialog'), /Detach 'console_1' from the session/); await page.click('.rb-dialog button:text-is("Yes")'); await settle(); assert.equal(did('move').length, 2);
}));

test('a console that connects or goes to another session stays the chosen one, with its tab', browser, () => withWindow({}, async ({ page, update, pick, chosen, texts, context, tree }) => {
  const at = (id, clients, more) => ({ resultsIn: 'databaseOutput', front: undefined, sources: [source('pg', 'live.pg', [session(id, clients, more), session('p9', [client('other')])])] });
  await update(at('waiting:c0', [client('c0', 'console')], { kind: 'waiting', connected: false })); await pick('console', 1); await update(at('p1', [client('c0', 'console')])); assert.deepEqual(await chosen(), ['console']);
  assert.equal(await page.getAttribute('.rb-dbs-column [aria-selected="true"]', 'data-key'), 'client:p1:c0');
  await update({ resultsIn: 'databaseOutput', sources: [source('pg', 'live.pg', [session('p9', [client('other'), client('c0', 'console')])])] }); assert.equal(await page.getAttribute('.rb-dbs-column [aria-selected="true"]', 'data-key'), 'client:p9:c0');
  await update(at('p1', [client('c0', 'console')])); await context('console'); await page.click('text="Open in New Tab"'); await update(at('waiting:c0', [client('c0', 'console')], { kind: 'waiting', connected: false }));
  assert.deepEqual([await texts('.rb-terminal-tab'), await tree()], [['All Services', 'console [live.pg]'], ['console', '  console']]);
}));

test('with the setting each session that comes has a tab of its own', browser, () => withWindow({ state: { ...usual(), tabPerSession: true } }, async ({ update, texts, tree }) => {
  assert.deepEqual(await texts('.rb-terminal-tab'), [], 'what was there when the window came up stays together');
  const state = { ...usual(), tabPerSession: true }; state.sources[1].sessions.unshift(session('p3', [client('new')], { sourceId: 'pg' })); await update(state);
  assert.deepEqual([await texts('.rb-terminal-tab'), await tree()], [['All Services', 'new [live.pg]'], ['new', '  new']]);
}));

test('the choice of the window is kept for each project', () => {
  const made = { exports: {} }; new Function('module', 'exports', esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainDatabaseServices.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(made, made.exports);
  const { readDatabaseServices, writeDatabaseServices } = made.exports, usual = readDatabaseServices(null, 'one');
  assert.deepEqual(usual, { byService: false, single: false, opened: true, active: true, tree: true, twice: true, left: 390 });
  const raw = writeDatabaseServices(null, 'one', { ...usual, single: true, left: 9 }); assert.deepEqual([readDatabaseServices(raw, 'one').single, readDatabaseServices(raw, 'one').left, readDatabaseServices(raw, 'two').single, readDatabaseServices('[1]', 'x').tree], [true, 390, false, true]);
});

/** The two views of the tool window and the split that Code OSS has them in: 1390 wide, and no view less than 228. */
function splitOfTwo({ orientation = 1, size = 1390, least = 228 } = {}) {
  const did = [], pane = id => ({ id, headerVisible: true, seen: true, isVisible() { return this.seen; }, setVisible(visible) { this.seen = visible; did.push(['seen', id, visible]); }, focus: () => did.push(['focus', id]) });
  const split = { shown: [true, true], sizes: [size - least, least], getViewSize: index => split.shown[index] ? split.sizes[index] : 0, isViewVisible: index => split.shown[index],
    setViewVisible(index, visible) { split.shown[index] = visible; did.push(['room', index, visible]); split.sizes = split.shown[0] && split.shown[1] ? [size - least, least] : split.shown.map(on => on ? size : 0); },
    resizeView(index, wide) { const own = Math.max(least, Math.min(size - least, wide)); split.sizes[index] = own; split.sizes[1 - index] = size - own; did.push(['size', index, own]); } };
  const container = { visible: true, isVisible: () => container.visible, panes: [pane('tree'), pane('results')], paneview: { orientation, splitview: split } }, tree = { width: 390, kept: [], keep(width) { if (width !== tree.width) { tree.width = width; tree.kept.push(width); } } };
  const { placeBeside } = Function(`${bundled()}\nreturn dbs;`)(); return { split, container, tree, ask: shown => { did.length = 0; return [placeBeside(container, 'results', shown, tree), ...did]; }, place: placeBeside };
}

test('the results view without room is out of sight too, so that its webview does not lie over the tree', () => {
  const { split, container, tree, ask, place } = splitOfTwo(), [first, results] = container.panes;
  assert.deepEqual(ask(false), [false, ['room', 1, false], ['seen', 'results', false]]); assert.deepEqual([first.headerVisible, results.headerVisible, first.seen], [false, false, true]);
  assert.deepEqual(ask(false), [false], 'nothing is done twice'); assert.deepEqual(ask(true), [true, ['room', 1, true], ['size', 0, 390], ['seen', 'results', true]]); assert.deepEqual(ask(true), [true]);
  // Code OSS shows every view of a window that comes back, also the one without room.
  ask(false); results.seen = true; assert.deepEqual(ask(false), [false, ['seen', 'results', false]]);
  container.visible = false; assert.deepEqual(ask(true), [true, ['room', 1, true], ['size', 0, 390]], 'in a hidden window it stays out of sight');
  assert.deepEqual([place(undefined, 'results', true, tree), place({ panes: [first], paneview: { splitview: split } }, 'results', true, tree)], [false, false]);
});

test('the tree keeps its width beside the results, takes the one the user gives it, and leaves all room to them while it is not shown', () => {
  const { split, tree, ask } = splitOfTwo(); ask(true); assert.deepEqual([split.sizes, tree.kept], [[390, 1000], []], 'also when both were there from the beginning');
  // The line between them is moved by the user. Another row, and the same one again.
  split.sizes = [520, 870]; ask(true); assert.deepEqual([split.sizes, tree.kept], [[520, 870], [520]]); split.sizes = [300, 1090]; ask(false); ask(true); assert.deepEqual([split.sizes, tree.kept], [[300, 1090], [520, 300]]);
  const wide = tree.width, kept = []; tree.width = 0; tree.keep = width => kept.push(width); assert.deepEqual(ask(true), [true, ['room', 0, false]]); assert.deepEqual([split.sizes, ask(true)], [[0, 1390], [true]]); assert.deepEqual(kept, [300], 'its last width, and none while it is not shown');
  assert.deepEqual(ask(false), [false, ['room', 0, true], ['room', 1, false], ['seen', 'results', false]], 'another row has its details beside the tree'); ask(true); tree.width = wide; tree.keep = () => {};
  assert.deepEqual(ask(true), [true, ['room', 0, true], ['size', 0, 300]]);
  // One above the other, as at the left or right side: the height is the user's affair after the first time.
  const other = splitOfTwo({ orientation: 0, size: 800, least: 120 }); other.ask(true); assert.deepEqual([other.split.sizes, other.tree.kept], [[320, 480], []]); other.split.sizes = [200, 600]; other.ask(true); assert.deepEqual([other.split.sizes, other.tree.kept], [[200, 600], []]);
  // Before the window has a size nothing is settled.
  const early = splitOfTwo(); early.split.sizes = [0, 0]; assert.deepEqual(early.ask(true), [true]); early.split.sizes = [1162, 228]; early.ask(true); assert.deepEqual(early.split.sizes, [390, 1000]);
});
