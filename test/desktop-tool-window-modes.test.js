'use strict';

// View Mode of every tool window (docs/desktop-06020-tool-windows-apart.md): desktop/workbench/rocketbrainToolWindowModes.ts in a browser with
// a small model of the views of Code OSS, and in the workbench the menus that choose a mode.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8'), runtime = browserRuntime();
let browser, script; test.after(() => browser?.close());

/** A page with an editor, a side at the left and a lower one. Each tool window is a composite of Code OSS with a counter as its state. */
async function pageOf(t, saved) {
  browser ??= await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  script ??= await workbenchBundle("export * from './rocketbrainToolWindowModes'; export { groupHeaderTabs, toolWindowHelp } from './rocketbrainToolWindowLayouts';", 'made');
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }); t.after(() => page.close()); const errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${css}body{margin:0} /* Code OSS */ .monaco-workbench.nosidebar .part.sidebar, .monaco-workbench.nopanel .part.panel { display: none !important; visibility: hidden !important }</style><div class="monaco-workbench rb-workbench" style="position:relative;height:700px"><div class="monaco-grid-view"><div class="part editor"><div class="editor-group-container"><textarea id="editor"></textarea></div></div><div class="part sidebar" id="side"></div><div class="part panel" id="lower"></div></div><div id="overlay"></div></div>`);
  await page.addScriptTag({ content: script });
  await page.evaluate(saved => {
    const store = new Map(saved ? [['rocketbrain.workbench.toolWindowViewModes.v1', JSON.stringify(saved)]] : []), log = [], parts = { 'workbench.parts.sidebar': document.querySelector('#side'), 'workbench.parts.panel': document.querySelector('#lower') };
    const tools = [{ id: 'commit', label: 'Commit', kind: 'container', part: 'workbench.parts.sidebar' }, { id: 'find', label: 'Find', kind: 'container', part: 'workbench.parts.panel' }, { id: 'terminal', label: 'Terminal', kind: 'view', part: 'workbench.parts.panel' }];
    const composites = new Map(), shown = {}, w = window.w = { store, log, tools, windows: [], isMenuOpen: false, isEnding: false, mode: 'java', fails: false };
    const composite = id => {
      if (composites.has(id)) return composites.get(id); const box = document.createElement('div'); box.className = 'composite viewlet'; box.id = `box-${id}`; box.innerHTML = '<button>0</button>'; const button = box.firstChild; button.onclick = () => { button.textContent = Number(button.textContent) + 1; };
      let titled; const own = { box, isVisible: false, size: undefined, actions: [{ id: 'run', label: 'Refresh', class: 'codicon codicon-refresh', run: () => log.push(`${id} refresh`) }, { id: 'vs.actions.separator', label: '' }, { id: 'more', label: 'More', actions: [{ id: 'a', label: 'One', run: () => log.push(`${id} one`) }, { id: 'b', label: 'Two', enabled: false }] }], getContainer: () => box, setVisible(visible) { own.isVisible = visible; }, focus: () => button.focus(), openView: view => { log.push(`view ${view}`); return { id: view }; }, getActions: () => own.actions, onTitleAreaUpdate: fn => { titled = fn; return { dispose() { titled = undefined; } }; }, title: () => titled?.() };
      composites.set(id, own); return own;
    };
    const sides = () => { const { classList } = document.querySelector('.monaco-workbench'); classList.toggle('nosidebar', !shown['workbench.parts.sidebar']); classList.toggle('nopanel', !shown['workbench.parts.panel']); }; sides();
    const openDocked = id => { const part = tools.find(tool => tool.id === id).part, own = composite(id), before = shown[part]; if (before && before !== id) { composite(before).box.remove(); composite(before).isVisible = false; } shown[part] = id; parts[part].append(own.box); own.box.style.display = ''; own.isVisible = true; sides(); return own; };
    const closeDocked = id => { const part = tools.find(tool => tool.id === id).part; if (shown[part] !== id) return; delete shown[part]; composite(id).box.remove(); composite(id).box.style.display = 'none'; composite(id).isVisible = false; sides(); };
    Object.assign(w, { shown, composite, openDocked });
    w.modes = made.createToolWindowModes({
      root: document.querySelector('.monaco-workbench'), storage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }, mode: () => w.mode, tools: () => tools, containerOf: id => id === 'terminal' ? 'terminal-container' : id === 'find.view' ? 'find' : id, partOf: id => tools.find(tool => tool.id === id)?.part,
      take: async id => { const own = openDocked(id); await 0; closeDocked(id); return own; }, dock: async id => { log.push(`dock ${id}`); openDocked(id); }, undock: async id => { log.push(`close ${id}`); closeDocked(id); }, isDocked: id => Object.values(shown).includes(id), hasFocus: id => composite(id).box.contains(document.activeElement),
      layOut: (own, width, height) => { own.size = [Math.round(width), Math.round(height)]; }, size: part => part.endsWith('panel') ? { width: 1000, height: 240 } : { width: 300, height: 600 }, isRight: () => false, styles: '.own{}',
      async open(options) {
        if (w.fails) throw new Error('No window'); const frame = document.createElement('iframe'); frame.style.cssText = 'width:500px;height:400px;border:0'; document.body.append(frame); const inner = frame.contentWindow, container = document.createElement('div'); container.className = 'monaco-workbench'; container.style.cssText = 'position:relative;height:400px'; inner.document.body.append(container); const listeners = { before: new Set(), gone: new Set() }, on = name => fn => (listeners[name].add(fn), { dispose: () => listeners[name].delete(fn) });
        const own = { options, container, window: inner, bounds: { x: 20, y: 30, width: 500, height: 400, ...options.bounds }, createState: () => ({ bounds: own.bounds }), onBeforeUnload: on('before'), onUnload: on('gone'), dispose() { if (own.isClosed) return; own.isClosed = true; for (const name of ['before', 'gone']) for (const fn of [...listeners[name]]) fn(); frame.remove(); } }; w.windows.push(own); return own;
      },
      menu: (options, id, point, place) => log.push(`menu ${id} ${place ?? 'options'}`), actions: (anchor, rows) => { w.rows = rows; }, isEnding: () => w.isEnding, isMenuOpen: () => w.isMenuOpen, changed() {}, focused: root => { w.focused = root.getAttribute('aria-label'); }, moved: id => log.push(`moved ${id}`), keep() {}, editor: () => document.querySelector('#editor').focus(), say: error => log.push(`error ${error.message}`),
    });
  }, saved);
  const seen = () => page.evaluate(() => { const docks = Object.fromEntries(Object.entries(w.shown).map(([part, id]) => [part.split('.').at(-1), id])); return { docks, apart: w.modes.seats().map(seat => `${seat.label} ${seat.mode}`), saved: JSON.parse(w.store.get('rocketbrain.workbench.toolWindowViewModes.v1') ?? '{}') }; });
  return { page, seen };
}

test('Undock puts the views with their state above the editor, until the editor is used', { skip: runtime.skip }, async t => {
  const { page, seen } = await pageOf(t); await page.evaluate(async () => { w.openDocked('commit').box.firstChild.click(); await w.modes.set('commit', 'undock'); });
  const at = () => page.evaluate(() => { const root = w.modes.frame('commit'), box = root?.getBoundingClientRect(), own = w.composite('commit'); return root && { before: root.previousElementSibling.className, place: [box.left, box.top, box.width, box.bottom], text: own.box.textContent, inFrame: root.querySelector('.content').contains(own.box), isVisible: own.isVisible, size: own.size, focus: document.activeElement === own.box.firstChild, title: root.querySelector('h2').textContent, buttons: [...root.querySelectorAll('.title button')].map(button => button.getAttribute('aria-label')) }; });
  const first = await at(); assert.deepEqual([first.before, first.text, first.inFrame, first.isVisible, first.focus, first.title], ['monaco-grid-view', '1', true, true, true, 'Commit']); assert.deepEqual(first.place.slice(0, 3), [42, 42, 300]); assert.deepEqual(first.buttons, ['Refresh', 'More', 'Options for Commit', 'Hide']); assert.ok(first.size[0] >= 296 && first.size[1] > 560, String(first.size));
  assert.deepEqual(await seen(), { docks: {}, apart: ['Commit undock'], saved: { java: { commit: { mode: 'undock', open: true } }, database: {} } });
  // Its buttons look like those of a docked window, and the menu of its header.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rb-apart > .title > button')].map(button => { const look = getComputedStyle(button); return [look.backgroundColor, look.borderTopWidth, look.height]; })), [['rgba(0, 0, 0, 0)', '0px', '26px'], ['rgba(0, 0, 0, 0)', '0px', '26px']]);
  await page.click('button[aria-label=Refresh]'); await page.click('button[aria-label=More]'); assert.deepEqual(await page.evaluate(() => w.rows.map(row => [row.title, !!row.disabled])), [['One', false], ['Two', true]]);
  await page.click('button[aria-label="Options for Commit"]'); await page.click('.rb-apart h2', { button: 'right' }); await page.evaluate(() => { w.composite('commit').actions = []; w.composite('commit').title(); }); assert.deepEqual((await at()).buttons, ['Options for Commit', 'Hide']);
  assert.deepEqual(await page.evaluate(() => w.log), ['moved commit', 'commit refresh', 'menu commit options', 'menu commit header']);
  // A menu keeps it, and the editor closes it.
  await page.evaluate(() => { w.isMenuOpen = true; w.modes.left(document.querySelector('#editor')); }); assert.ok(await at()); await page.evaluate(() => { w.isMenuOpen = false; w.modes.left(w.composite('commit').box); w.modes.left(document.querySelector('#overlay')); }); assert.ok(await at());
  await page.evaluate(async () => { w.modes.left(document.querySelector('#lower')); await w.modes.show('nothing'); }); assert.equal(await at(), undefined, 'another tool window'); await page.evaluate(() => w.modes.show('commit'));
  await page.evaluate(async () => { w.modes.left(document.querySelector('#editor')); await w.modes.show('nothing'); }); assert.equal(await at(), undefined); assert.deepEqual((await seen()).saved.java, { commit: { mode: 'undock' } }); assert.equal(await page.evaluate(() => w.composite('commit').isVisible || document.contains(w.composite('commit').box)), false);
  // Code OSS opens it, and finds it there; the other window of the side takes its place.
  assert.equal(await page.evaluate(async () => await w.modes.opening('container', 'commit')(true) === w.composite('commit')), true); assert.equal((await at()).focus, true); assert.equal(await page.evaluate(() => w.modes.composite('commit') === w.composite('commit') && w.modes.opening('container', 'find') === undefined), true);
  await page.keyboard.press('Shift+Escape'); await page.evaluate(() => w.modes.show('nothing')); assert.equal(await at(), undefined); assert.equal(await page.evaluate(() => document.activeElement.id), 'editor');
  await page.evaluate(async () => { await w.modes.show('commit'); w.tools[0].part = 'workbench.parts.panel'; await w.modes.hide('commit'); await w.modes.show('commit'); await w.modes.set('find', 'undock'); }); assert.deepEqual((await seen()).apart, ['Find undock']);
  assert.deepEqual(await page.evaluate(() => { const box = w.modes.frame('find').getBoundingClientRect(); return [box.left, box.right, box.height]; }), [42, 958, 240]);
  await page.evaluate(() => w.modes.set('find', 'dock-pinned')); assert.deepEqual(await seen(), { docks: { panel: 'find' }, apart: [], saved: { java: { commit: { mode: 'undock' }, find: { mode: 'dock-pinned' } }, database: {} } });
});

test('Float and Window have a window of their own, and remember where it was', { skip: runtime.skip }, async t => {
  const { page, seen } = await pageOf(t); await page.evaluate(async () => { w.openDocked('terminal').box.firstChild.click(); await w.modes.set('terminal', 'float'); });
  const own = () => page.evaluate(() => { const own = w.windows.at(-1), root = w.modes.frame('terminal'), box = w.composite('terminal').box; return { mode: own.options.mode, asked: own.options.bounds, isThere: !!root && own.window.document.contains(root) && root.contains(box), text: box.textContent, classes: root?.className, style: own.container.querySelector('.rb-workbench-style')?.textContent, drag: root && own.window.getComputedStyle(root).position, size: w.composite('terminal').size }; });
  const first = await own(); assert.deepEqual([first.mode, first.isThere, first.text, first.style, first.classes], ['float', true, '1', '.own{}', 'part panel pane-composite-part rb-project-detached rb-apart rb-project-float rb-tool-window-active']); assert.deepEqual([first.asked.width, first.asked.height], [1000, 240], 'as large as at its side'); assert.deepEqual(await page.evaluate(() => [Math.round(window.screenX + (window.outerWidth - 1000) / 2), Math.round(window.screenY + (window.outerHeight - 240) / 2)]), [first.asked.x, first.asked.y], 'in the middle of the main window'); assert.deepEqual(await page.evaluate(() => [[...w.windows[0].window.document.querySelectorAll('.title button')].map(button => button.getAttribute('aria-label')), w.windows[0].options.label]), [['Refresh', 'More', 'Dock', 'Options for Terminal', 'Hide'], 'Terminal']); assert.ok(first.size[0] > 300, String(first.size));
  // Dock puts it back to its side.
  await page.evaluate(async () => { w.windows[0].window.document.querySelector('.rb-apart-dock').click(); await w.modes.show('nothing'); }); assert.deepEqual([(await seen()).apart, (await seen()).docks], [[], { panel: 'terminal' }]); await page.evaluate(async () => { await w.modes.set('terminal', 'float'); w.windows[0] = w.windows.pop(); });
  // To the other kind of window, where the first one was.
  await page.evaluate(async () => { w.windows[0].bounds = { x: 5, y: 6, width: 700, height: 450 }; await w.modes.set('terminal', 'window'); }); assert.deepEqual(await page.evaluate(() => [w.windows[0].isClosed, w.windows.length, w.windows[1].options.mode, w.windows[1].options.bounds]), [true, 2, 'window', { x: 5, y: 6, width: 700, height: 450 }]); assert.equal((await own()).text, '1');
  assert.deepEqual(await page.evaluate(() => { const view = w.modes.opening('view', 'terminal')(true); return view.then(view => [view, w.modes.at(w.composite('terminal').box), w.modes.at(document.body)]); }), [{ id: 'terminal' }, 'terminal', undefined]);
  // The system closes it: it is not open any more, and comes back with the next command.
  await page.evaluate(() => w.windows[1].dispose()); assert.deepEqual(await seen(), { docks: {}, apart: [], saved: { java: { terminal: { mode: 'window', bounds: { x: 5, y: 6, width: 700, height: 450 } } }, database: {} } });
  await page.evaluate(() => w.modes.opening('container', 'terminal-container')(false)); assert.deepEqual((await seen()).apart, ['Terminal window']); assert.equal(await page.evaluate(() => w.modes.closing('view', 'terminal') && !w.modes.closing('container', 'commit')), true); await page.evaluate(() => w.modes.show('nothing')); assert.deepEqual((await seen()).apart, []);
  // With the app it goes and comes.
  await page.evaluate(async () => { await w.modes.show('terminal'); w.isEnding = true; w.windows.at(-1).dispose(); }); assert.equal((await seen()).saved.java.terminal.open, true);
  // No window: the tool window is at its side, and the error is told.
  assert.equal(await page.evaluate(async () => { w.isEnding = false; w.fails = true; return await w.modes.set('find', 'float').catch(error => error.message); }), 'No window'); assert.deepEqual([(await seen()).docks, (await seen()).saved.java.find], [{ panel: 'find' }, { mode: 'dock-pinned' }]);
});

test('each mode has its windows, Dock Unpinned closes without the focus, and views that were taken come back', { skip: runtime.skip }, async t => {
  const { page, seen } = await pageOf(t, { java: { commit: { mode: 'undock', open: true }, find: { mode: 'dock-unpinned' }, terminal: { mode: 'sideways' }, x: null }, database: { find: { mode: 'window', open: true, bounds: { x: 1, y: 2, width: 3, height: 4 } } } });
  await page.evaluate(() => w.modes.enter()); assert.deepEqual([(await seen()).apart, await page.evaluate(() => document.activeElement === document.body)], [['Commit undock'], true]);
  await page.evaluate(async () => { w.mode = 'database'; await w.modes.leave(); await w.modes.enter(); }); assert.deepEqual((await seen()).apart, ['Find window']); assert.ok(await page.evaluate(() => w.windows[0].options.bounds.width >= 300 && w.windows[0].options.bounds.x !== 1), 'bounds that are none');
  await page.evaluate(async () => { w.mode = 'java'; await w.modes.leave(); await w.modes.enter(); }); assert.deepEqual([(await seen()).apart, (await seen()).saved.java.commit.open, (await seen()).saved.database.find.open], [['Commit undock'], true, true]);
  // Dock Unpinned.
  const later = () => page.evaluate(() => new Promise(resolve => setTimeout(resolve, 20))); await page.evaluate(() => { w.openDocked('find').focus(); w.modes.left(document.activeElement); }); await later(); assert.deepEqual((await seen()).docks, { panel: 'find' }); await page.evaluate(() => { document.querySelector('#editor').focus(); w.isMenuOpen = true; w.modes.left(document.activeElement); w.isMenuOpen = false; }); await later(); assert.deepEqual((await seen()).docks, { panel: 'find' }); await page.evaluate(() => w.modes.left(document.activeElement)); await later(); assert.deepEqual((await seen()).docks, {});
  // Code OSS opened the last container of the side.
  await page.evaluate(async () => { await w.modes.show('commit'); w.openDocked('commit'); w.modes.strayed(); await w.modes.show('nothing'); }); assert.deepEqual([(await seen()).apart, (await seen()).docks, await page.evaluate(() => [document.querySelectorAll('.rb-apart').length, w.modes.frame('commit').contains(w.composite('commit').box)])], [['Commit undock'], {}, [1, true]]);
  // A layout by name.
  const kept = await page.evaluate(() => w.modes.snapshot()); assert.deepEqual(kept, { commit: { mode: 'undock', open: true }, find: { mode: 'dock-unpinned' } }); await page.evaluate(async kept => { await w.modes.restore({}); w.none = w.modes.seats().length; await w.modes.restore(kept); await w.modes.enter(); }, kept); assert.equal(await page.evaluate(() => w.none), 0); assert.deepEqual((await seen()).apart, ['Commit undock']);
});

test('Group Tabs shows the chosen tab and a list, and Help knows the pages', { skip: runtime.skip }, async t => {
  const { page } = await pageOf(t); await page.evaluate(() => {
    const header = document.createElement('div'); header.className = 'title'; header.innerHTML = '<div class="rb-terminal-tabs"><div class="rb-terminal-tab" aria-label="One">One</div><div class="rb-terminal-tab rb-selected" aria-label="Two">Two</div><div class="rb-terminal-tab">Three</div></div><button class="options">o</button>'; document.querySelector('.monaco-workbench').append(header);
    w.draw = isOn => made.groupHeaderTabs(header.querySelector('.options'), isOn, (point, rows) => { w.rows = rows; }); header.addEventListener('click', event => { const tab = event.target.closest('.rb-terminal-tab'); if (!tab) return; header.querySelector('.rb-selected').classList.remove('rb-selected'); tab.classList.add('rb-selected'); });
  });
  const tabs = () => page.evaluate(() => [[...document.querySelectorAll('.title .rb-terminal-tab')].filter(tab => tab.getClientRects().length).map(tab => tab.textContent), document.querySelectorAll('.rb-group-tabs').length]);
  assert.deepEqual(await tabs(), [['One', 'Two', 'Three'], 0]); await page.evaluate(() => { w.draw(true); w.draw(true); }); assert.deepEqual(await tabs(), [['Two'], 1]); await page.click('.rb-terminal-tab.rb-selected'); assert.equal(await page.evaluate(() => { const count = w.rows.length; w.rows = []; return count; }), 3, 'the name opens the list too'); await page.click('.rb-group-tabs'); assert.deepEqual(await page.evaluate(() => { w.rows[2].run(); return w.rows.map(row => row.title); }), ['One', 'Two', 'Three']); assert.deepEqual(await tabs(), [['Three'], 1]);
  await page.evaluate(() => w.draw(false)); assert.deepEqual(await tabs(), [['One', 'Two', 'Three'], 0]); assert.deepEqual(await page.evaluate(() => [made.toolWindowHelp('java', 'Find'), made.toolWindowHelp('database', 'Find'), made.toolWindowHelp('java', 'Database Explorer'), made.toolWindowHelp('java', 'Notifications') ?? null]), ['https://www.jetbrains.com/help/idea/find-tool-window.html', 'https://www.jetbrains.com/help/datagrip/find-tool-window.html', 'https://www.jetbrains.com/help/idea/database-tool-window.html', null]);
});

// The workbench.
const composites = document => { const made = new Map(); return id => { if (!made.has(id)) { const box = document().createElement('div'); made.set(id, { box, getContainer: () => box, setVisible(visible) { this.isVisible = visible; }, focus() {}, layout() {}, getActions: () => [] }); } return made.get(id); }; };
const menuOf = workbench => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
const rowsOf = workbench => menuOf(workbench).children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
const rowOf = (workbench, text) => { const row = menuOf(workbench).children.find(row => (row.children[0] ?? row).textContent === text); return row && (row.children[0] ?? row); };
const choices = (workbench, text) => menuOf(workbench).children.find(row => row.children[0]?.textContent === text).children[1].children;
const openHeader = (workbench, part) => { const title = workbench.toolHeader(part); title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 400, preventDefault() {}, stopImmediatePropagation() {} }); };

test('every tool window offers the five modes, Remove from Sidebar and Help', async () => {
  let workbench; workbench = createWorkbench('intellij', false, 1, [], { composite: composites(() => workbench.root.ownerDocument) }); await flush();
  workbench.button('Terminal').click(); await flush(); const title = workbench.toolHeader('panel'); title.children.find(child => child.className.includes('rb-tool-header-options')).click();
  assert.deepEqual(choices(workbench, 'View Mode').map(item => [item.textContent, item.attributes.get('aria-checked')]), [['Dock Pinned', 'true'], ['Dock Unpinned', 'false'], ['Undock', 'false'], ['Float', 'false'], ['Window', 'false']]);
  choices(workbench, 'View Mode')[2].click(); for (let turn = 0; turn < 20; turn++) await flush();
  const { apart } = workbench.instance; assert.deepEqual([apart.mode('terminal'), apart.isOpen('terminal')], ['undock', true]); assert.equal(workbench.button('Terminal').attributes.get('aria-pressed'), 'true'); assert.equal(workbench.root.children.filter(child => child.className.includes('rb-apart')).length, 1);
  // The button closes it, and opens it where it was.
  workbench.button('Terminal').click(); for (let turn = 0; turn < 20; turn++) await flush(); assert.equal(apart.isOpen('terminal'), false); workbench.button('Terminal').click(); for (let turn = 0; turn < 20; turn++) await flush(); assert.equal(apart.isOpen('terminal'), true);
  await apart.set('terminal', 'dock-pinned'); for (let turn = 0; turn < 20; turn++) await flush(); assert.equal(workbench.root.children.filter(child => child.className.includes('rb-apart')).length, 0);
  // Remove from Sidebar: the button goes until the window is opened from elsewhere.
  title.children.find(child => child.className.includes('rb-tool-header-options')).click(); assert.ok(rowsOf(workbench).includes('Remove from Sidebar')); rowOf(workbench, 'Remove from Sidebar').click(); for (let turn = 0; turn < 20; turn++) await flush();
  assert.equal(workbench.button('Terminal').classList.contains('rb-tool-removed'), true); workbench.button('Terminal').click(); for (let turn = 0; turn < 20; turn++) await flush(); assert.equal(workbench.button('Terminal').classList.contains('rb-tool-removed'), false);
  // A command that opens the window by itself brings the button back too, as it does for Project.
  title.children.find(child => child.className.includes('rb-tool-header-options')).click(); rowOf(workbench, 'Remove from Sidebar').click(); for (let turn = 0; turn < 20; turn++) await flush(); assert.equal(workbench.button('Terminal').classList.contains('rb-tool-removed'), true);
  await workbench.instance.views.openView('terminal', true); for (let turn = 0; turn < 20; turn++) await flush(); workbench.instance.updateToolButtons(); assert.equal(workbench.button('Terminal').classList.contains('rb-tool-removed'), false);
  await workbench.instance.removeProjectFromSidebar(); for (let turn = 0; turn < 10; turn++) await flush(); assert.equal(workbench.button('Project').hidden, true); await workbench.instance.views.openView('rocketbrain.project', true); for (let turn = 0; turn < 10; turn++) await flush(); workbench.instance.updateToolButtons(); assert.equal(workbench.button('Project').hidden, false);
  workbench.button('Find')?.click(); for (let turn = 0; turn < 10; turn++) await flush(); openHeader(workbench, 'panel'); if (rowOf(workbench, 'Help')) { rowOf(workbench, 'Help').click(); await flush(); const call = workbench.events.filter(event => event[0] === 'command' && event[1] === 'vscode.open').at(-1); assert.match(String(call[2]?.path ?? call[2]), /help\/idea\/|jetbrains/u); }
});
