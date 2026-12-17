'use strict';

// The Services window (desktop/workbench/rocketbrainServicesWindow.ts) on a page with a stand-in for the debugger. What the original
// shows is written down in docs/desktop-03290-services.md.

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { openDebugWindows } = require('./helpers/debug-window-page');

const runtime = browserRuntime(), browser = { skip: runtime ? false : 'no browser', timeout: 120_000 };
const row = (name, type = 'application', more = {}) => ({ id: name.toLowerCase(), name, type, ...more });
const configurations = [row('Cover'), row('Kilo', 'application', { folder: 'Tools' }), row('Lima', 'application', { folder: 'Tools' }), row('Shop', 'spring-boot'), row('App', 'application', { temporary: true })];
const inTree = (tree, text) => `${tree} .rb-gitw-row:has(:text-is("${text}"))`;
const stateOf = more => ({ configurations, selected: null, recent: [], pinned: [], expanded: false, file: null, context: { id: 'kilo', name: 'Kilo' }, ...more });

async function withServices({ types, options, state = {} }, run) {
  const app = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await app.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    const { calls } = await openDebugWindows(page, { width: 1303, height: 760, services: { state: stateOf(state), ...(types || options) && { kept: JSON.stringify({ shop: { ...types && { types }, ...options } }) } } });
    const texts = selector => page.$$eval(selector, items => items.filter(item => item.getClientRects().length).map(item => item.textContent.replaceAll('​', ''))), settle = () => page.waitForTimeout(100);
    // The rows of the tree with their depth.
    const tree = () => page.$$eval('.rb-svc-left .rb-gitw-row', items => items.map(item => `${'  '.repeat(Number(item.getAttribute('aria-level')) - 1)}${item.textContent}`));
    const menu = () => page.$$eval('.rb-tool-window-context-menu > button, .rb-tool-window-context-menu > hr', items => items.map(item => item.tagName === 'HR' ? '-' : `${item.disabled || item.getAttribute('aria-disabled') === 'true' ? '(off) ' : ''}${item.querySelector('span')?.textContent ?? item.textContent}`));
    const rowOf = text => inTree('.rb-svc-left', text), pick = text => page.click(rowOf(text)), context = text => page.click(rowOf(text), { button: 'right' });
    const start = (name, { type = 'application', debug = false, more = {} } = {}) => page.evaluate(([name, type, debug, more]) => { (window.programs ??= {})[name] = maker.start(name, { run: !debug, window: { type }, more: { rocketbrainConfiguration: name.toLowerCase(), ...more } }); }, [name, type, debug, more]).then(settle);
    const end = (name, code = 0) => page.evaluate(([name, code]) => { programs[name].print(`Process finished with exit code ${code}\n`); programs[name].end(); }, [name, code]).then(settle);
    await run({ page, calls, texts, settle, tree, menu, pick, context, start, end, named: name => calls.filter(call => call[0] === name).map(call => call[1]) });
    assert.deepEqual(errors, []);
  } finally { await app.close(); }
}

test('an empty window offers to add a service, and several types of configurations are added at once', browser, () => withServices({}, async ({ page, texts, settle, tree, menu }) => {
  assert.deepEqual([await texts('.rb-svc-blank button'), await texts('.rb-svc-right'), await tree()], [['Connect to Docker or Podman', 'Add service'], ['Choose a service to see its details'], []]);
  await page.click('[aria-label="Add Service"]'); assert.deepEqual(await menu(), ['Run Configuration…', '(off) Docker Registry…']);
  await page.click('text=Run Configuration…'); assert.equal((await texts('.rb-run-popup-title'))[0], 'Add Configuration');
  const choose = (text, modifiers) => page.click(`.rb-run-popup-row:has(:text-is("${text}"))`, { modifiers });
  await choose('Spring Boot', ['Control']); await choose('JUnit', ['Control']); assert.equal((await page.$$('.rb-run-popup-row[aria-checked="true"]')).length, 2);
  await choose('JUnit', ['Control']); await choose('Application'); await settle();
  assert.deepEqual(await page.evaluate(() => store().types), ['http', 'spring-boot', 'application']);
  assert.deepEqual(await tree(), ['Application', '  Tools', '    Kilo', '    Lima', '  Cover', '  App', 'Spring Boot', '  Shop'], 'in the order of the configurations window, folders first');
}));

test('a program of a type in Services runs there: its row is chosen and its console stands beside the tree', browser, () => withServices({ types: ['application'] }, async ({ page, calls, texts, settle, start, end, pick, named }) => {
  await pick('Cover'); assert.deepEqual(await texts('.rb-svc-right > .rb-dbg-empty'), ['Run or stop the selected configurations']);
  await page.click('.rb-svc-right [aria-label="Debug"]'); await page.click('.rb-svc-right [aria-label="Run"]'); assert.deepEqual(named('rocketbrain.java.runWidget.run'), [{ id: 'cover', debug: true }, { id: 'cover', debug: false }]);
  await start('Cover'); await page.evaluate(() => programs.Cover.print('hello\n')); await settle();
  assert.ok((await texts('.rb-svc-right .rb-dbg-service'))[0].includes('hello'));
  assert.deepEqual(await page.evaluate(() => ['run', 'debug', 'services'].map(kind => windows.side(kind).runs.length)), [0, 0, 1], 'the Run window is not used');
  assert.deepEqual([await page.$$eval('.rb-svc-ran', items => items.map(item => item.textContent)), (await page.$$('.rb-svc-left .rb-dbg-live')).length], [['Cover'], 1]);
  assert.ok(calls.some(call => call[0] === 'show' && call[1] === 'services'));
  await start('Kilo', { debug: true }); assert.deepEqual([await page.$$eval('.rb-svc-left [aria-selected="true"]', items => items.map(item => item.textContent)), (await page.$$('.rb-svc-right .rb-dbg-debug')).length], [['Kilo'], 1], 'the last one that started is chosen');
  await end('Cover'); await pick('Cover'); assert.ok((await texts('.rb-svc-right'))[0].includes('exit code 0'));
  await page.click('.rb-svc-right [aria-label="Run \'Cover\'"]'); await settle(); assert.deepEqual(calls.at(-1), ['rerun', 'Cover', 'run']);
  await page.evaluate(() => { services.state = { ...services.state, configurations: services.state.configurations.map(item => item.id === 'shop' ? { ...item, type: 'application' } : item) }; });
  await page.evaluate(() => maker.start('Other', { run: true, window: { type: 'junit' } })); await settle();
  assert.equal(await page.evaluate(() => windows.side('run').runs.length), 1, 'another type goes to Run');
}));

test('the rows are grouped by status and folders, and groups without rows are left out', browser, () => withServices({ types: ['application', 'spring-boot'], options: { byStatus: true } }, async ({ page, settle, tree, start, end }) => {
  await start('Cover'); await end('Cover', 1); await start('Kilo'); await start('App'); await end('App');
  assert.deepEqual(await tree(), ['Application', '  Running', '    Tools', '      Kilo', '  Failed', '    Cover', '  Finished', '    App', '  Not Started', '    Tools', '      Lima', 'Spring Boot', '  Not Started', '    Shop']);
  await page.click('[aria-label="View Options"]'); await page.hover('text=Run Configurations'); await page.click('.rb-tool-window-context-menu >> text="Not Started"'); await settle();
  assert.deepEqual(await tree(), ['Application', '  Running', '    Tools', '      Kilo', '  Failed', '    Cover', '  Finished', '    App', 'Spring Boot']);
  await page.evaluate(() => { for (const name of ['byType', 'byStatus', 'byService']) commands; }); await page.focus('.rb-svc-left .rb-gitw-tree'); await page.keyboard.press('Control+Alt+T'); await settle();
  assert.equal((await tree())[0], 'Run Dashboard'); assert.equal(await page.evaluate(() => store().byService), true);
}));

test('a type lists its configurations with boxes, also for the new ones', browser, () => withServices({ types: ['application', 'spring-boot'] }, async ({ page, texts, settle, tree, pick }) => {
  await pick('Application'); assert.deepEqual(await texts('.rb-svc-type-row'), ['Cover', 'Kilo', 'Lima', 'App']);
  await page.click('.rb-svc-type-row:has-text("Lima")'); await page.click('text=Show new configurations'); await settle();
  await page.evaluate(() => { services.state = { ...services.state, configurations: [...services.state.configurations, { id: 'new', name: 'New', type: 'application' }, { id: 'more', name: 'More', type: 'spring-boot' }] }; made.refresh(); });
  assert.deepEqual(await tree(), ['Application', '  Tools', '    Kilo', '  Cover', '  App', 'Spring Boot', '  Shop', '  More']);
  await page.click('.rb-svc-type-row:has-text("New")'); assert.ok((await tree()).includes('  New'));
  await page.click('text=Apply to all types'); await page.evaluate(() => { services.state = { ...services.state, configurations: [...services.state.configurations, { id: 'last', name: 'Last', type: 'spring-boot' }] }; made.refresh(); });
  assert.deepEqual([(await tree()).slice(-2), await page.isDisabled('text=Apply to all types')], [['  Shop', '  More'], true]);
  await page.click('text=Show new configurations'); assert.deepEqual(await page.evaluate(() => Object.keys(store().known)), ['spring-boot']);
}));

test('the menu and the keys of a row act on its configuration', browser, () => withServices({ types: ['application', 'spring-boot'] }, async ({ page, calls, settle, tree, menu, context, pick, start, end, named }) => {
  const all = ['Run', 'Debug', '-', 'Edit Configuration…', 'Copy Configuration…', '-', 'Hide Configuration', 'Remove Configuration Type from Services', 'Open Running Configuration in New Tab', '-', 'Group Configurations…', '-', 'Open in New Tab', 'Open Each in New Tab', 'Open Each Type in New Tab', '-', 'Delete…', '-', 'Jump to Source'];
  await context('Cover'); assert.deepEqual(await menu(), all); await page.click('text=Jump to Source');
  await page.keyboard.press('Escape'); await start('Cover'); await context('Cover'); assert.deepEqual((await menu()).slice(10, 13), ['Clear Console', '(off) Clear Content', '-'], 'what runs keeps its content'); await page.keyboard.press('Escape');
  await end('Cover'); await context('Cover'); await page.click('text=Clear Content'); await settle(); assert.deepEqual(await page.$$eval('.rb-svc-ran', items => items.length), 0);
  await pick('Shop'); for (const key of ['Shift+F4', 'Control+D', 'F4', 'Control+Shift+F10']) await page.keyboard.press(key); await page.dblclick(inTree('.rb-svc-left', 'Lima')); await settle();
  assert.deepEqual(calls.filter(call => String(call[0]).startsWith('rocketbrain.')).map(call => [call[0].split('.').at(-1), call[1]]).filter(([name]) => name !== 'springService'),
    [['source', 'cover'], ['runConfigurationsDialog', { selectedId: 'shop', edit: true }], ['runConfigurationsDialog', { selectedId: 'shop', edit: true, copy: true }], ['source', 'shop'], ['run', { id: 'shop', debug: false }], ['run', { id: 'lima', debug: false }]]);
  await pick('Cover'); await page.click(inTree('.rb-svc-left', 'App'), { modifiers: ['Control'] }); await context('App'); assert.deepEqual((await menu()).filter(text => text.startsWith('(off)')), ['(off) Edit Configuration…', '(off) Copy Configuration…', '(off) Jump to Source']);
  await page.click('text=Group Configurations…'); await page.keyboard.type('Own'); await page.keyboard.press('Enter'); await settle(); assert.deepEqual(named('rocketbrain.java.runWidget.group'), [{ ids: ['cover', 'app'], folder: 'Own' }]);
  await context('Shop'); await page.click('text=Hide Configuration'); assert.ok(!(await tree()).includes('  Shop'));
  await pick('App'); await page.keyboard.press('Delete'); await page.click('.rb-dialog button:text-is("Yes"), .rb-dialog button:text-is("Delete"), .rb-dialog button:text-is("Remove")'); await settle(); assert.deepEqual(named('rocketbrain.java.runWidget.remove'), ['app']);
  await pick('Application'); await page.keyboard.press('Delete'); assert.equal(await page.textContent('.rb-dialog .rb-gitd-text'), 'Remove Application from Services?'); await page.click('.rb-dialog button:text-is("No")'); assert.ok((await tree()).includes('Application'));
  await page.keyboard.press('Delete'); await page.click('.rb-dialog button:text-is("Remove")'); await settle(); assert.deepEqual(await page.evaluate(() => store().types), ['spring-boot']);
}));

test('a run stays with a configuration that is kept under another id, and the keys of the window work without its tree', browser, () => withServices({ types: ['application'], options: { byStatus: true } }, async ({ page, settle, tree, start, end }) => {
  await start('App'); await end('App'); assert.ok((await tree()).join('|').includes('  Finished|    App'));
  await page.evaluate(() => { services.state.configurations = services.state.configurations.map(item => item.id === 'app' ? { ...item, id: 'kept', temporary: false, folder: 'Own' } : item); made.refresh(); }); await settle();
  assert.ok((await tree()).join('|').includes('  Finished|    Own|      App'), (await tree()).join('|'));
  await page.evaluate(() => commands['rocketbrain.desktop.services.tree']()); await settle(); assert.equal(await page.isVisible('.rb-svc-left'), false);
  await page.keyboard.press('Control+Shift+T'); await settle(); assert.equal(await page.isVisible('.rb-svc-left'), true); assert.ok(await page.evaluate(() => document.activeElement.closest('.rb-svc-left') !== null));
}));

test('a service opens in a tab of the window and leaves the tree while the tab is there', browser, () => withServices({ types: ['application', 'spring-boot'] }, async ({ page, texts, settle, tree, context, pick, start }) => {
  await start('Cover'); await context('Cover'); await page.click('text="Open in New Tab"'); await settle();
  assert.deepEqual([await texts('.rb-terminal-tab'), await page.isVisible('.rb-svc-left'), (await texts('.rb-svc-right .rb-dbg-service')).length], [['All Services', 'Cover'], false, 1]);
  await page.click('text=All Services'); assert.ok(!(await tree()).includes('  Cover'));
  // A row of the tree dropped on the title, and a type with its rows.
  const from = await page.locator(inTree('.rb-svc-left', 'Application')).boundingBox(); await page.mouse.move(from.x + 60, from.y + 10); await page.mouse.down(); await page.mouse.move(500, 20); await page.mouse.up(); await settle();
  assert.deepEqual([await texts('.rb-terminal-tab'), await tree()], [['All Services', 'Cover', 'Application'], ['Application', '  Tools', '    Kilo', '    Lima', '  Cover', '  App']]);
  for (const name of ['Application', 'Cover']) { await page.hover(`.rb-terminal-tab:has-text("${name}")`); await page.click(`[aria-label="Close ${name}"]`); } await settle();
  assert.deepEqual([await texts('.rb-terminal-tab'), (await tree()).includes('  Cover')], [[], true]);
  await page.evaluate(() => services.kept && commands['rocketbrain.desktop.services.tree']()); assert.equal(await page.isVisible('.rb-svc-left'), false); await page.evaluate(() => commands['rocketbrain.desktop.services.tree']());
  await pick('Kilo'); await context('Kilo'); await page.click('text=Open Running Configuration in New Tab'); await start('Kilo'); assert.deepEqual(await texts('.rb-terminal-tab'), ['All Services', 'Kilo']);
}));

test('Configure Services Tool Window moves types between Services and the other windows, with the running programs', browser, () => withServices({ types: ['http', 'application'] }, async ({ page, calls, settle, tree, start }) => {
  await start('Cover'); await page.evaluate(() => { maker.start('Shop', { run: true, window: { type: 'spring-boot' }, more: { rocketbrainConfiguration: 'shop' } }); }); await settle();
  assert.deepEqual(await page.evaluate(() => ['run', 'services'].map(kind => windows.side(kind).runs.map(run => run.name))), [['Shop'], ['Cover']]);
  await page.evaluate(() => commands['rocketbrain.desktop.services.configure']());
  const side = index => page.$$eval('.rb-svc-configure-side', (items, index) => [...items[index].querySelectorAll('.rb-gitw-row')].map(item => item.textContent), index);
  assert.deepEqual([await side(0), await side(1)], [['Docker', 'Docker Registries', 'Language Servers (LSP)', 'Run/Debug Configuration Types', 'Application', 'HTTP Request'], ['Run/Debug']]);
  await page.click(inTree('.rb-svc-configure-side:nth-child(1)', 'Application')); await page.click('text=Exclude >');
  await page.dblclick('.rb-svc-configure-side:nth-child(3) .rb-gitw-row'); await page.click(inTree('.rb-svc-configure-side:nth-child(3)', 'Spring Boot')); await page.click('text=< Include');
  const before = calls.length; await page.click('.rb-gitd button:text-is("OK")'); await settle();
  assert.deepEqual(await page.evaluate(() => [store().types, ...['run', 'services'].map(kind => windows.side(kind).runs.map(run => run.name))]), [['http', 'spring-boot'], ['Cover'], ['Shop']]);
  assert.deepEqual(await tree(), ['Spring Boot', '  Shop']);
  assert.ok(calls.slice(before).some(call => call[0] === 'show'), 'the window that holds the moved program comes up');
}));

test('the choice is kept for each project, and a new project starts with the types chosen for new ones', async () => {
  const { buildSync } = require('esbuild'), path = require('node:path'), made = { exports: {} };
  new Function('module', 'exports', buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainServicesWindow.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(made, made.exports);
  const { readServices, writeServices } = made.exports, usual = readServices(null, 'one');
  assert.deepEqual([usual.types, usual.left, usual.active, usual.byStatus], [['http'], 390, true, false]);
  let raw = writeServices(null, 'one', { ...usual, types: ['application'] }); raw = writeServices(raw, '', { types: ['http', 'junit'] });
  assert.deepEqual([readServices(raw, 'one').types, readServices(raw, 'two').types], [['application'], ['http', 'junit']]);
  for (let index = 0; index < 60; index++) raw = writeServices(raw, `p${index}`, { ...usual, left: 200 });
  assert.deepEqual([Object.keys(JSON.parse(raw)).length, readServices(raw, 'two').types, readServices(raw, 'p59').left, readServices('[1]', 'x').types, readServices('{"x":{"types":[1,"jar"],"left":9}}', 'x').left], [42, ['http', 'junit'], 200, ['http'], 390]);
});
