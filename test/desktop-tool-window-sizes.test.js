'use strict';

// Side by side, Widescreen, Remember size, the window title, the folders in lists of files and the search of More Tool Windows
// (docs/desktop-05590-tool-window-sizes.md): desktop/workbench/rocketbrainToolWindowSizes.ts with a small model of the sides of Code OSS, and the
// popups in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

let made; test.before(async () => { made = new Function(`${await workbenchBundle("export * from './rocketbrainToolWindowHalves'; export * from './rocketbrainToolWindowSizes'; export { folderNote, noteFolders } from './rocketbrainRecentFiles';", 'made')}; return made;`)(); });

const PROJECT = 'project', COMMIT = 'commit', NOTES = 'notes', COVER = 'workbench.view.extension.rocketbrain-coverage', RUN = 'run', OUTLINE = 'outline', TERMINAL = 'terminal', EXPLORER = 'workbench.view.explorer';
/** A window of 1400: each side shows one container and has a size, and a container divides its own room among its views. */
function windowOf({ storage = new Map(), options = {}, mode = 'java' } = {}) {
  const w = { storage, options: { left: false, right: false, remember: false, ...options }, mode, size: { left: 440, right: 300, bottom: 300 }, shown: {}, share: {}, views: { [PROJECT]: [PROJECT], [COMMIT]: [COMMIT], [NOTES]: [NOTES], [COVER]: [COVER], [RUN]: [RUN], [TERMINAL]: [TERMINAL], [EXPLORER]: ['files', OUTLINE] }, laid: [], maximized: {} };
  const home = structuredClone(w.views), sides = { [PROJECT]: 'left', [COMMIT]: 'left', [EXPLORER]: 'left', [NOTES]: 'right', [COVER]: 'right', [RUN]: 'bottom', [TERMINAL]: 'bottom' }, containerOf = view => Object.keys(w.views).find(id => w.views[id].includes(view));
  const store = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }, take = view => { const from = containerOf(view); w.views[from] = w.views[from].filter(one => one !== view); if (!home[from] && !w.views[from].length) { if (w.shown[sides[from]] === from) delete w.shown[sides[from]]; delete w.views[from]; } };
  const halves = made.createToolWindowHalves({
    storage: store, mode: () => w.mode, tools: () => [PROJECT, COMMIT, NOTES, COVER, RUN].map(id => ({ id, kind: 'container' })).concat({ id: OUTLINE, kind: 'view' }, { id: TERMINAL, kind: 'view' }),
    registered: id => home[id] ?? [], active: id => w.views[id] ?? [], containerOf, defaultContainerOf: view => Object.keys(home).find(id => home[id].includes(view)), sideOf: id => sides[id], shown: side => w.shown[side],
    join: (view, id) => { take(view); w.views[id].push(view); }, alone: (view, side) => { take(view); const id = `own-${view}`; w.views[id] = [view]; sides[id] = side; }, moveContainer: (id, side) => { if (w.shown[sides[id]] === id) delete w.shown[sides[id]]; sides[id] = side; },
    share: id => w.sizes.places.beside(id) ? undefined : w.share[id], setShare: (id, share) => { if (!w.sizes.places.beside(id)) w.share[id] = share; }, open: view => w.open(view, 'view'),
  });
  w.sizes = made.createToolWindowSizes(halves, { storage: store, mode: () => w.mode, options: () => ({ ...w.options }), shown: side => w.shown[side], size: side => w.maximized[side] ?? w.size[side], setSize: (side, size) => { delete w.maximized[side]; w.size[side] = Math.round(size); }, share: id => w.share[id], setShare: (id, share) => { w.share[id] = share; }, layOut: id => { w.laid.push(id); } });
  w.open = (id, kind = home[id] ? 'container' : 'view') => { const { view, then } = w.sizes.places.opening(kind, id), container = view || kind === 'view' ? containerOf(view ?? id) : id; w.shown[sides[container]] = container; then?.(); };
  w.close = (id, kind = home[id] ? 'container' : 'view') => { if (!w.sizes.places.closing(kind, id)) { const container = kind === 'container' ? id : containerOf(id); if (w.shown[sides[container]] === container) delete w.shown[sides[container]]; } };
  /** What a side shows, with the widths of its two windows when they stand beside each other. */
  w.at = side => { const id = w.shown[side]; if (!id) return undefined; const views = w.views[id]; if (!w.sizes.places.beside(id)) return [...views, w.size[side]]; const second = Math.round(w.size[side] * w.share[id]); return [views[0], w.size[side] - second, views[1], second]; };
  w.drag = (side, size) => { w.size[side] = size; w.sizes.measured(); };
  return w;
}

test('beside each other two windows have their own widths, and the side is as wide as both', () => {
  const w = windowOf({ options: { left: true } }); w.open(PROJECT); assert.deepEqual(w.at('left'), [PROJECT, 440]);
  w.open(OUTLINE); assert.deepEqual(w.at('left'), [PROJECT, 440, OUTLINE, 340]); assert.ok(w.laid.includes(PROJECT));
  // The border between them, and then one after the other closes.
  w.share[PROJECT] = 200 / 780; w.close(OUTLINE); assert.deepEqual(w.at('left'), [PROJECT, 580]);
  w.open(OUTLINE); assert.deepEqual(w.at('left'), [PROJECT, 580, OUTLINE, 200]);
  w.close(PROJECT); assert.deepEqual(w.at('left'), [OUTLINE, 200]); w.open(PROJECT); assert.deepEqual(w.at('left'), [PROJECT, 580, OUTLINE, 200]);
  // Another one in the first place has the width of that place.
  w.open(COMMIT); assert.deepEqual(w.at('left'), [COMMIT, 580, OUTLINE, 200]); w.drag('left', 390); w.close(OUTLINE); assert.deepEqual(w.at('left'), [COMMIT, 290]);
  // The other side is as it was: one above the other, in the width of the side.
  w.open(NOTES); w.open(COVER); assert.deepEqual(w.at('right'), [NOTES, COVER, 300]); assert.equal(w.share[NOTES], 0.5);
  // The next window of the application knows the widths.
  const next = windowOf({ storage: w.storage, options: { left: true } }); next.open(PROJECT); next.open(OUTLINE); assert.deepEqual(next.at('left'), [PROJECT, 290, OUTLINE, 100]);
});

test('the setting turns two open windows', () => {
  const w = windowOf(); w.open(PROJECT); w.open(OUTLINE); w.share[PROJECT] = 0.3; assert.deepEqual(w.at('left'), [PROJECT, OUTLINE, 440]);
  w.options.left = true; w.sizes.changed(); assert.deepEqual(w.at('left'), [PROJECT, 440, OUTLINE, 340]); assert.equal(w.laid.at(-1), PROJECT);
  w.options.left = false; w.sizes.changed(); assert.deepEqual(w.at('left'), [PROJECT, OUTLINE, 440]); assert.equal(w.share[PROJECT], 0.5);
  const laid = w.laid.length; w.sizes.changed(); assert.equal(w.laid.length, laid, 'another setting');
});

test('Remember size gives each window the size it had, else a side has one', () => {
  const off = windowOf(); off.open(PROJECT); off.open(COMMIT); off.drag('left', 620); off.open(PROJECT); assert.deepEqual(off.at('left'), [PROJECT, 620]);
  const w = windowOf({ options: { remember: true } }); w.open(PROJECT); w.drag('left', 621); w.open(COMMIT); assert.deepEqual(w.at('left'), [COMMIT, 621], 'one without a size takes the one of the side');
  w.drag('left', 511); w.open(PROJECT); assert.deepEqual(w.at('left'), [PROJECT, 621]); w.open(COMMIT); assert.deepEqual(w.at('left'), [COMMIT, 511]);
  // Two of them, one above the other, have the width of the first.
  w.open(OUTLINE); assert.deepEqual(w.at('left'), [COMMIT, OUTLINE, 511]); w.close(COMMIT); assert.deepEqual(w.at('left'), [OUTLINE, 511]);
  // The lower ones have heights. A side that was hidden and dragged in between comes back as the window needs it.
  w.open(RUN); w.drag('bottom', 494); w.open(TERMINAL); w.drag('bottom', 324); w.open(RUN); assert.deepEqual(w.at('bottom'), [RUN, 494]); delete w.shown.bottom; w.open(TERMINAL); assert.deepEqual(w.at('bottom'), [TERMINAL, 324]);
  // A maximized window keeps the size of before.
  w.maximized.bottom = 324; w.size.bottom = 900; w.open(RUN); assert.deepEqual(w.at('bottom'), [RUN, 494]); w.open(TERMINAL); assert.deepEqual(w.at('bottom'), [TERMINAL, 324]);
  // Turned off, the windows share one size again, and what was kept is gone.
  w.options.remember = false; w.sizes.changed(); w.drag('bottom', 400); w.open(RUN); assert.deepEqual(w.at('bottom'), [RUN, 400]); w.options.remember = true; w.sizes.changed(); w.open(TERMINAL); assert.deepEqual(w.at('bottom'), [TERMINAL, 400]);
  // DataGrip mode has sizes of its own.
  w.mode = 'database'; w.size.bottom = 250; w.open(RUN); w.mode = 'java'; assert.equal(JSON.parse(w.storage.get('rocketbrain.workbench.toolWindowSizes')).java.places['bottom first'], 400);
});

test('a layout comes with the sizes of its sides', async () => {
  const w = windowOf({ options: { left: true, remember: true } }); w.open(PROJECT); w.open(OUTLINE); assert.deepEqual(w.at('left'), [PROJECT, 440, OUTLINE, 340]);
  assert.equal(await w.sizes.arrange(async () => { w.open(COMMIT); w.open(OUTLINE); w.size.left = 390; return 'done'; }), 'done'); assert.deepEqual(w.at('left').filter(item => typeof item === 'string'), [COMMIT, OUTLINE]); assert.equal(w.size.left, 390);
  w.sizes.places.reset(); assert.deepEqual(JSON.parse(w.storage.get('rocketbrain.workbench.toolWindowSizes')).java, { places: {}, windows: {} });
  for (const saved of ['', 'x', 'null', '[]', '{"java":3}', '{"java":{"places":{"left first":"wide","left second":3},"windows":[]}}']) { const other = windowOf({ storage: new Map([['rocketbrain.workbench.toolWindowSizes', saved]]), options: { left: true } }); other.open(PROJECT); other.open(OUTLINE); assert.deepEqual(other.at('left'), [PROJECT, 440, OUTLINE, 340], saved); }
});

test('files whose names stand twice tell their folders', () => {
  const at = file => ({ path: `/D:/work/${file}`, fsPath: `d:\\work\\${file.replaceAll('/', '\\')}` }), project = { path: '/D:/work/shop', name: 'shop' }, note = (file, isMany = false, own = project) => made.folderNote(at(file), own, isMany);
  assert.equal(note('shop/web/src/web/Main.java'), 'web\\src\\web'); assert.equal(note('shop/core/settings.properties'), 'core'); assert.equal(note('shop/pom.xml'), 'shop'); assert.equal(note('shop/web/pom.xml', true), 'shop\\web'); assert.equal(note('other/pom.xml'), 'd:\\work\\other'); assert.equal(note('shop2/a/pom.xml'), 'd:\\work\\shop2\\a'); assert.equal(note('a/pom.xml', false, undefined), 'd:\\work\\a');
  assert.equal(made.folderNote({ path: '/work/shop/a/b.txt', fsPath: '/work/shop/a/b.txt' }, { path: '/work/shop/', name: 'shop' }, false), 'a');
  // The list of files that were open has the drive in the other case. Elsewhere two such folders are not the same.
  assert.equal(made.folderNote({ path: '/d:/work/shop/core/a.txt', fsPath: 'd:\\work\\shop\\core\\a.txt' }, project, false), 'core');
  assert.equal(made.folderNote({ path: '/work/Shop/a/b.txt', fsPath: '/work/Shop/a/b.txt' }, { path: '/work/shop', name: 'shop' }, false), '/work/Shop/a');
  const row = (label, folder) => ({ label, folder, icon: 'file', open() {} }), rows = [row('pom.xml', 'web'), row('Main.java', 'src'), row('pom.xml', 'core'), row('Main.java', 'src'), row('Untitled'), row('Untitled')]; made.noteFolders(rows, item => item.folder); assert.deepEqual(rows.map(item => item.note), ['web', undefined, 'core', undefined, undefined, undefined]);
});

const settle = async () => { for (let index = 0; index < 6; index++) await flush(); };
test('Widescreen puts the lower windows between the others', async () => {
  const workbench = createWorkbench('intellij', false, 1, []), alignments = []; await settle(); const { instance } = workbench; let alignment = instance.layout.getPanelAlignment(), isWide = false; assert.equal(alignment, 'justify');
  instance.layout.getPanelAlignment = () => alignment; instance.layout.setPanelAlignment = value => { alignment = value; alignments.push(value); }; const before = instance.configuration.getValue; instance.configuration.getValue = key => key === 'rocketbrain.toolWindows.widescreen' ? isWide : before?.call(instance.configuration, key);
  instance.alignBottomToolWindows(); assert.deepEqual(alignments, []); isWide = true; instance.alignBottomToolWindows(); isWide = false; instance.alignBottomToolWindows(); assert.deepEqual(alignments, ['center', 'justify']);
});

const runtime = browserRuntime(), css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8'); let browser; test.after(() => browser?.close());
async function open(t) {
  browser ??= await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.setContent(`<!doctype html><style>${css}body{margin:0;font:13px "Segoe UI"}:root{--vscode-menu-background:#2b2d30;--vscode-menu-foreground:#dfe1e5;--vscode-menu-selectionBackground:#2e436e;--vscode-menu-selectionForeground:#fff;--vscode-descriptionForeground:#868a91;--vscode-errorForeground:#f75464}</style><div class="monaco-workbench rb-workbench" style="height:600px"><button id="before">before</button></div>`);
  await page.addScriptTag({ content: await workbenchBundle("export { createMenuSearch } from './rocketbrainMenuSearch'; export { showSwitcher } from './rocketbrainToolWindowLayouts'; export { showRecentFiles } from './rocketbrainRecentFiles';") });
  return page;
}
const shot = async (page, name) => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); };

test('typing in the list of tool windows finds a row', { skip: runtime.skip }, async t => {
  const page = await open(t);
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), menu = document.createElement('div'); menu.className = 'rb-tool-window-context-menu rb-more-tool-windows-menu rb-more-tool-windows-beside'; menu.style.cssText = 'left:40px;top:40px'; menu.tabIndex = -1;
    const rows = ['Bookmarks', 'Coverage', 'Run', 'Hierarchy', 'Learn', 'TODO', 'Database Changes'].map(label => { const element = document.createElement('button'); element.className = 'rb-tool-window-context-item rb-more-tool-window-row'; element.innerHTML = `<span class="rb-more-tool-window-label">${label}</span>`; element.disabled = label === 'Learn'; menu.append(element); return { element, label, isUsable: label !== 'Learn' }; });
    root.append(menu); window.chosen = []; const search = made.createMenuSearch(menu, rows, index => { window.chosen.push(rows[index]?.label ?? null); rows.forEach((row, at) => row.element.classList.toggle('rb-selected', at === index)); if (index === undefined) menu.focus(); else rows[index].element.focus(); });
    window.left = []; document.addEventListener('keydown', event => { if (!search(event)) window.left.push(event.key); }); rows[0].element.focus();
  });
  const seen = () => page.evaluate(() => { const menu = document.querySelector('.rb-more-tool-windows-menu'); return { rows: [...menu.querySelectorAll('.rb-more-tool-window-row')].filter(row => row.getClientRects().length).map(row => row.textContent), typed: menu.querySelector('.rb-menu-search')?.innerText.trim(), isRed: !!menu.querySelector('.rb-none'), none: menu.querySelector('.rb-menu-search-none')?.textContent, chosen: window.chosen.at(-1), focus: document.activeElement.textContent, height: menu.offsetHeight }; });
  const { height, rows: all } = await seen(); assert.equal(all.length, 7);
  await page.keyboard.press(' '); assert.deepEqual(await page.evaluate(() => left), [' '], 'a space alone is no search');
  await page.keyboard.press('r'); let now = await seen(); assert.deepEqual(now, { rows: ['Bookmarks', 'Coverage', 'Run', 'Hierarchy', 'Learn'], typed: 'r', isRed: false, none: undefined, chosen: 'Run', focus: 'Run', height }); await shot(page, '0559-more-tools');
  // The starts of the words count too, and a row that cannot be opened is not chosen.
  await page.keyboard.press('Backspace'); now = await seen(); assert.deepEqual([now.rows.length, now.typed, now.chosen], [7, undefined, 'Bookmarks']); await page.keyboard.type('dch'); assert.deepEqual((await seen()).rows, ['Database Changes']); await page.keyboard.press('Escape'); await page.keyboard.type('lea'); now = await seen(); assert.deepEqual([now.rows, now.chosen], [['Learn'], null]);
  await page.keyboard.type('x'); now = await seen(); assert.deepEqual([now.rows, now.isRed, now.none, now.height], [[], true, 'Nothing to show', height]); await shot(page, '0559-more-tools-none');
  await page.locator('.rb-menu-search-clear').click(); now = await seen(); assert.deepEqual([now.rows.length, now.typed, now.none, now.height], [7, undefined, undefined, height]);
  // Escape with letters takes them away, without them it is the list's own; keys with Ctrl are not letters.
  await page.keyboard.press('t'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Control+b'); await page.keyboard.press('ArrowDown'); assert.deepEqual((await page.evaluate(() => left)).filter(key => key !== ' ' && key !== 'Control'), ['Escape', 'b', 'ArrowDown']);
});

test('the Switcher shows the icons, colors and folders of its files', { skip: runtime.skip }, async t => {
  const page = await open(t);
  await page.evaluate(() => {
    const style = document.createElement('style'); style.textContent = '.changed { color: rgb(110, 164, 246) !important; } .java-icon::before { content: "J"; }'; document.head.append(style);
    const row = (label, note) => ({ label, note, icon: 'file', detail: `D:\\shop\\${note ?? ''}`, open() {} }); window.files = [row('Main.java', 'web\\src\\web'), row('Main.java', 'core\\src\\core'), row('notes.md')];
    window.dress = (item, element, label) => { if (item.label !== 'Main.java') return; element.querySelector('.rb-switcher-icon').className = 'rb-switcher-icon monaco-icon-label java-icon'; label.classList.add('changed'); };
    made.showSwitcher(document.querySelector('.monaco-workbench'), [{ label: 'Project', icon: 'files', key: '1', open() {} }], files, 1, false, () => {}, dress);
  });
  const rows = () => page.evaluate(() => [...document.querySelectorAll('.rb-switcher-files .rb-switcher-row')].map(row => { const label = row.querySelector('.rb-switcher-label'), note = row.querySelector('.rb-switcher-note'), icon = row.querySelector('.rb-switcher-icon'); return [label.firstChild.textContent, note?.textContent ?? '', getComputedStyle(label).color, note ? getComputedStyle(note).color : '', icon.className.includes('java-icon'), icon.offsetWidth]; }));
  assert.deepEqual(await rows(), [['Main.java', 'web\\src\\web', 'rgb(110, 164, 246)', 'rgb(134, 138, 145)', true, 16], ['Main.java', 'core\\src\\core', 'rgb(255, 255, 255)', 'rgb(134, 138, 145)', true, 16], ['notes.md', '', 'rgb(223, 225, 229)', '', false, 16]]); await shot(page, '0559-switcher');
  await page.keyboard.press('Escape');
  // Recent Files has the folders too, also while letters are typed.
  await page.evaluate(() => made.showRecentFiles(document.querySelector('.monaco-workbench'), { tools: [], files, edited: [], editedOnly: false, dress, locations() {} })); assert.deepEqual((await rows()).map(row => row[1]), ['web\\src\\web', 'core\\src\\core', '']); await page.keyboard.type('ma'); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rb-switcher-files .rb-switcher-label')].map(label => label.textContent)), ['Main.javaweb\\src\\web', 'Main.javacore\\src\\core']);
});
