'use strict';

// The popups of the run widget (desktop/workbench/rocketbrainRunWidget.ts) in a browser. Recordings: docs/desktop-02980-run-widget.md.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = () => buildSync({ entryPoints: [path.join(workbenchDir, 'rocketbrainRunWidget.ts')], bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
const config = (name, more) => ({ id: name.toLowerCase(), name, type: 'application', ...more });
const stateOf = more => ({ configurations: [], selected: null, recent: [], pinned: [], expanded: false, file: { name: 'Main.java', runnable: true }, context: { name: 'Main' }, ...more });

async function open(t, state, { programs = [], ready = true, script } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), failures = [];
  page.on('pageerror', error => failures.push(String(error)));
  const styles = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${styles}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px"><div class="rb-workbench-header" style="position:relative;height:40px">
    <div class="rb-header-run-configuration" style="position:absolute;left:500px;top:6px;grid-area:auto;justify-self:start"><button id="widget" style="width:110px;height:28px"><span class="codicon"></span><span class="rb-workbench-label"></span></button></div>
    <button id="run" style="position:absolute;left:640px;top:6px">r</button><button id="debug" style="position:absolute;left:670px;top:6px">d</button><button id="more" style="position:absolute;left:720px;top:6px">m</button></div><input id="editor" style="margin-top:300px"></div>`);
  await page.addScriptTag({ content: bundle() });
  await page.evaluate(([state, programs, ready, script]) => {
    const at = id => document.getElementById(id), stored = new Map();
    Object.assign(window, { asked: [], calls: [], programs, ready, script, names: undefined, stored, file: '/project/src/demo/Main.java' });
    window.widget = made.createRunWidget({ root: document.querySelector('.monaco-workbench'), dialogs: { closeDialog: undefined }, widget: at('widget'),
      buttons: () => ({ run: at('run'), debug: at('debug') }), run: async (command, argument) => { calls.push([command.replace('rocketbrain.java.runWidget.', ''), argument]); },
      say: error => asked.push(String(error)), programs: () => window.programs.map(item => ({ ...item, stop: () => calls.push(['stop', item.name]) })), file: () => window.file, ready: () => window.ready,
      script: () => window.script, edit: id => calls.push(['edit', id]), show: item => calls.push(['show', item.name]), read: key => stored.get(key) ?? null, write: (key, value) => stored.set(key, value), named: names => { window.names = names; }, caret: () => window.caret });
    widget.update(state); at('widget').onclick = () => widget.open(); at('more').onclick = () => widget.more(at('more')); at('editor').focus();
  }, [state, programs, ready, script]);
  const calls = () => page.evaluate(() => calls.splice(0).map(([name, argument]) => argument === undefined ? [name] : [name, argument]));
  // Each popup as its rows; a caption stands in brackets.
  const rows = index => page.locator('.rb-run-popup').nth(index ?? 0).locator('.rb-run-popup-list > *').evaluateAll(list => list.map(item => item.matches('.rb-run-popup-line') ? '-'
    : item.matches('.rb-run-popup-caption') ? `[${item.textContent}]` : `${item.querySelector('.rb-run-popup-number')?.textContent ? `${item.querySelector('.rb-run-popup-number').textContent} ` : ''}${item.querySelector('.rb-run-popup-name').textContent}${item.querySelector('.rb-run-popup-count')?.textContent ? ` ${item.querySelector('.rb-run-popup-count').textContent}` : ''}`));
  return { page, failures, calls, rows, popups: () => page.locator('.rb-run-popup').count(), chosen: index => page.locator('.rb-run-popup').nth(index ?? 0).locator('.rb-run-popup-row.rb-chosen .rb-run-popup-name').textContent(),
    update: next => page.evaluate(next => widget.update(next), next), press: async (...keys) => { for (const key of keys) await page.keyboard.press(key); } };
}

test('a few configurations stand in one list below the button; a row chooses and its buttons start', { skip: runtime.skip }, async t => {
  const four = [config('Echo'), config('Kilo'), config('Waiting'), config('App', { temporary: true })];
  const view = await open(t, stateOf({ configurations: four, selected: 'kilo' })), { page, calls } = view;
  assert.equal(await page.locator('#widget').getAttribute('title'), 'Run / Debug Configurations');
  await page.locator('#widget').click();
  assert.deepEqual(await view.rows(), ['Echo', 'Kilo', 'Waiting', 'App', '-', 'Current File', '-', 'Edit Configurations…']);
  const box = await page.locator('.rb-run-popup').boundingBox(), first = await page.locator('.rb-run-popup-row').first().boundingBox();
  assert.deepEqual([box.x, box.y, box.width, first.y - box.y, first.height], [502, 40, 310, 8, 24]);
  assert.equal(await view.chosen(), 'Echo', 'the first row, not the chosen configuration');
  assert.deepEqual(await page.locator('.rb-run-popup-icon.rb-faint').count(), 1, 'the temporary one is dimmer');
  await page.locator('.rb-run-popup-row', { hasText: 'Waiting' }).click();
  assert.deepEqual(await calls(), [['select', 'waiting']]);
  assert.equal(await view.popups(), 0);
  // The keys: Right goes to the buttons of the row, Enter presses.
  await page.locator('#widget').click();
  await view.press('ArrowRight', 'ArrowRight', 'Enter');
  assert.deepEqual(await calls(), [['run', { id: 'echo', debug: true }]]);
  await page.locator('#widget').click();
  await view.press('ArrowUp', 'Enter');
  assert.deepEqual(await calls(), [['edit', 'kilo']]);
  await page.locator('#widget').click(); await page.keyboard.type('wa'); await page.keyboard.press('Enter');
  assert.deepEqual(await calls(), [['select', 'waiting']]);
  // Its button, Escape and a click elsewhere close it.
  await page.locator('#widget').click(); await page.locator('#widget').click();
  assert.equal(await view.popups(), 0);
  await page.locator('#widget').click(); await view.press('Escape');
  assert.equal(await view.popups(), 0);
  await page.locator('#widget').click(); await page.mouse.click(100, 600);
  assert.equal(await view.popups(), 0);
  assert.deepEqual(view.failures, []);
});

test('five configurations are grouped into pinned, recent and all', { skip: runtime.skip }, async t => {
  const many = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf'].map(name => config(name)), state = stateOf({ configurations: many, recent: ['golf', 'bravo', 'alfa', 'echo', 'delta', 'charlie'], pinned: ['bravo'] });
  const view = await open(t, state), { page, calls } = view;
  await page.locator('#widget').click();
  const head = ['[Pinned]', 'Bravo', '-', '[Recent Configurations]', 'Golf', 'Alfa', 'Echo', 'Delta', 'Charlie', '-', 'All Configurations 7'], foot = ['-', 'Current File', '-', 'Edit Configurations…'];
  assert.deepEqual(await view.rows(), [...head, ...foot]);
  await page.locator('.rb-run-popup-row', { hasText: 'All Configurations' }).click();
  assert.deepEqual(await view.rows(), [...head, ...many.map(item => item.name), ...foot]);
  assert.equal(await view.chosen(), 'All Configurations');
  await view.press('ArrowLeft');
  assert.deepEqual(await view.rows(), [...head, ...foot]);
  assert.deepEqual(await calls(), [['expand', true], ['expand', false]]);
  await view.press('Escape');
  // Nothing has run yet: no recent ones.
  await view.update(stateOf({ configurations: many, expanded: true })); await page.locator('#widget').click();
  assert.deepEqual((await view.rows()).slice(0, 3), ['All Configurations 7', 'Alfa', 'Bravo']);
  await view.press('Escape');
  await view.update(stateOf({ configurations: many.slice(0, 2), pinned: ['bravo'] })); await page.locator('#widget').click();
  assert.deepEqual(await view.rows(), ['[Pinned]', 'Bravo', '-', 'Alfa', '-', ...foot.slice(1)]);
  assert.deepEqual(view.failures, []);
});

test('the actions of a row: edit, save, pin and delete, which asks first', { skip: runtime.skip }, async t => {
  const view = await open(t, stateOf({ configurations: [config('Echo'), config('App', { temporary: true })], pinned: ['echo'] })), { page, calls } = view;
  const more = async name => { await page.locator('#widget').click(); const row = page.locator('.rb-run-popup-row', { hasText: name }); await row.hover(); await row.locator('.codicon-kebab-vertical').click(); };
  await more('App');
  assert.deepEqual(await view.rows(1), ["Run 'App' with Coverage", 'Edit…', 'Save Configuration', 'Delete', 'Pin']);
  assert.equal(await view.chosen(1), "Run 'App' with Coverage");
  const [list, row, menu] = [await page.locator('.rb-run-popup').nth(0).boundingBox(), await page.locator('.rb-run-popup-row', { hasText: /^App$/ }).boundingBox(), await page.locator('.rb-run-popup').nth(1).boundingBox()];
  assert.ok(Math.abs(menu.x - list.x - list.width) <= 3 && Math.abs(menu.y - row.y + 8) <= 1, JSON.stringify([list, row, menu]));
  await page.locator('.rb-run-popup').nth(1).getByText('Pin', { exact: true }).click();
  assert.equal(await view.popups(), 1, 'the list stays open');
  await view.press('ArrowRight');
  await view.press('Escape');
  await more('Echo');
  assert.deepEqual(await view.rows(1), ["Run 'Echo' with Coverage", 'Edit…', 'Delete', 'Unpin']);
  await view.press('ArrowLeft');
  assert.equal(await view.popups(), 1, 'Left goes back to the list');
  await view.press('Escape');
  await more('App'); await page.locator('.rb-run-popup').nth(1).getByText('Save Configuration').click();
  assert.equal(await view.popups(), 0);
  assert.deepEqual(await calls(), [['pin', { id: 'app', pinned: true }], ['save', 'app']]);
  const remove = async () => { await more('Echo'); await page.locator('.rb-run-popup').nth(1).getByText('Delete').click(); };
  await remove();
  assert.match(await page.locator('.rb-dialog, [role=dialog]').first().innerText(), /Confirmation[\s\S]*Are you sure you want to delete Echo\?[\s\S]*Don't ask again/);
  await page.getByRole('button', { name: 'No', exact: true }).click();
  assert.deepEqual(await calls(), []);
  await remove(); await page.getByLabel("Don't ask again").check(); await page.getByRole('button', { name: 'Yes', exact: true }).click();
  assert.deepEqual(await calls(), [['remove', 'echo']]);
  await remove();
  assert.deepEqual(await calls(), [['remove', 'echo']], 'it does not ask a second time');
  assert.deepEqual(view.failures, []);
});

test('a program that runs has a green dot, Rerun and Stop, and renames the buttons', { skip: runtime.skip }, async t => {
  const view = await open(t, stateOf({ configurations: [config('Echo'), config('Waiting')], selected: 'waiting' }), { programs: [{ name: 'Waiting', kind: 'run', configuration: 'Waiting', main: 'demo.Waiting' }] }), { page, calls } = view;
  assert.deepEqual(await page.evaluate(() => names), { off: false, run: "Rerun 'Application: Waiting'", debug: "Debug 'Waiting'", coverage: "Run 'Waiting' with Coverage", stop: "Stop 'Waiting'", context: 'Main.main()' });
  // One that runs with coverage is started again the same way.
  await page.evaluate(() => { programs[0].kind = 'cover'; }); await page.locator('#widget').click(); await page.locator('.rb-run-popup-row', { hasText: 'Waiting' }).hover(); await page.locator('.rb-run-popup-row .codicon-debug-rerun').click(); assert.deepEqual(await calls(), [['run', { id: 'waiting', debug: false, coverage: true }]]);
  await page.evaluate(() => { programs[0].kind = 'run'; }); await page.locator('#widget').click();
  assert.equal(await page.locator('.rb-live').count(), 1);
  const row = page.locator('.rb-run-popup-row', { hasText: 'Waiting' }); await row.hover();
  assert.deepEqual(await row.locator('.rb-run-popup-button').evaluateAll(list => list.map(item => item.title)), ["Rerun 'Waiting'", "Stop 'Waiting'", 'More Actions']);
  await row.locator('.codicon-debug-stop').click();
  assert.deepEqual(await calls(), [['stop', 'Waiting']]);
  // Show Running List: a small box at the top right; a name goes to its program.
  await page.evaluate(() => widget.list());
  const list = page.locator('.rb-running-list'), box = await list.boundingBox();
  assert.deepEqual([(await list.innerText()).split(/\n+/u), Math.round(box.x + box.width), box.y], [['Running List', 'Waiting', 'Click to navigate'], 1165, 27]);
  await list.getByText('Waiting').click();
  assert.deepEqual([await calls(), await list.count()], [[['show', 'Waiting']], 0]);
  await page.evaluate(() => widget.list()); await view.press('Escape');
  assert.equal(await list.count(), 0);
  // The program of the file in front, also without a configuration.
  await page.evaluate(() => { programs = [{ name: 'Main', kind: 'debug', configuration: 'Main', main: 'demo.Main' }]; });
  await view.update(stateOf()); assert.equal(await page.evaluate(() => widget.running().name), 'Main');
  await page.evaluate(() => { file = '/project/src/demo/Other.java'; }); assert.equal(await page.evaluate(() => widget.running()), undefined);
  assert.deepEqual(view.failures, []);
});

test('Current File runs what is in front, and a file that cannot run turns the buttons off', { skip: runtime.skip }, async t => {
  const view = await open(t, stateOf({ configurations: [config('Echo')] })), { page, calls } = view;
  assert.equal(await page.locator('#widget').innerText(), 'Current File');
  assert.equal(await page.locator('#widget .codicon').isVisible(), false, 'no icon beside it');
  assert.deepEqual(await page.locator('#run, #debug').evaluateAll(list => list.map(item => [item.title, item.disabled])), [["Run 'Main.java' Shift+F10", false], ["Debug 'Main.java' Shift+F9", false]]);
  await page.locator('#widget').click(); await view.press('ArrowDown', 'ArrowRight', 'Enter');
  assert.deepEqual(await calls(), [['select', null], ['run', { id: null, debug: false }]]);
  await page.locator('#more').click();
  assert.deepEqual(await view.rows(), ["Run 'Main.java' with Coverage", '-', 'Run with Parameters…']);
  await view.press('Escape');
  await view.update(stateOf({ configurations: [config('Echo')], file: { name: 'Dates.java', runnable: false }, context: null }));
  assert.deepEqual(await page.locator('#run, #debug').evaluateAll(list => list.map(item => [item.title, item.disabled])), Array(2).fill(['The file in the editor is not runnable', true]));
  assert.equal((await page.evaluate(() => names)).off, true);
  await page.locator('#more').click();
  assert.deepEqual(await view.rows(), ['Nothing here']);
  await view.press('Escape'); await view.update(stateOf({ configurations: [config('App', { temporary: true })], selected: 'app' })); await page.locator('#more').click();
  assert.deepEqual(await view.rows(), ["Run 'App' with Coverage", '-', '[Configuration]', 'Edit…', 'Save Configuration', 'Delete']);
  assert.deepEqual(view.failures, []);
});

test('the rows of an editor name the test at the caret when the menu opens', { skip: runtime.skip }, async t => {
  const { page } = await open(t, stateOf({ configurations: [], file: { name: 'CalcTest.java', runnable: true }, context: { name: 'CalcTest', tests: [{ name: 'CalcTest', from: 4, to: 30 }, { name: 'adds()', from: 6, to: 9 }, { name: 'Inner', from: 12, to: 20 }, { name: 'deep()', from: 14, to: 15 }] } }));
  assert.deepEqual(await page.evaluate(() => [undefined, 0, 5, 9, 13, 15, 25].map(line => { window.caret = line; return names.context; })), ['CalcTest', 'CalcTest', 'CalcTest', 'adds()', 'Inner', 'deep()', 'CalcTest']);
});

test('Run… lists every configuration and the one of the file; Shift turns Run into Debug', { skip: runtime.skip }, async t => {
  const view = await open(t, stateOf({ configurations: [config('Echo'), config('Kilo'), config('App', { temporary: true })], selected: 'kilo' })), { page, calls } = view;
  const pick = debug => page.evaluate(debug => widget.pick(debug), debug), title = page.locator('.rb-run-popup-title');
  await pick(false);
  assert.deepEqual(await view.rows(), ['0 Edit Configurations…', '-', 'Echo', '1 Kilo', 'App', '-', '2 Main']);
  assert.equal(await view.chosen(), 'Kilo');
  const box = await page.locator('.rb-run-popup').boundingBox();
  assert.deepEqual([box.width, Math.round(box.x + box.width / 2)], [194, 600]);
  assert.deepEqual([await title.textContent(), await page.locator('.rb-run-popup-footer').textContent()], ['Run', 'Hold Shift to Debug']);
  await page.keyboard.down('Shift'); assert.equal(await title.textContent(), 'Debug');
  await page.keyboard.press('Enter'); await page.keyboard.up('Shift');
  assert.deepEqual(await calls(), [['run', { id: 'kilo', debug: true }]]);
  await pick(false); await view.press('2');
  assert.deepEqual(await calls(), [['run', { id: null, debug: false, context: true }]]);
  await pick(true); assert.deepEqual([await title.textContent(), await page.locator('.rb-run-popup-footer').textContent()], ['Debug', 'Hold Shift to Run']);
  await view.press('1'); assert.deepEqual(await calls(), [['run', { id: 'kilo', debug: true }]]);
  await pick(false); await view.press('0'); assert.deepEqual(await calls(), [['edit', 'kilo']]);
  // Right opens what else can be done with it.
  await pick(false); await view.press('ArrowRight');
  assert.deepEqual(await view.rows(1), ['Run', 'Debug', 'Cover', '-', 'Edit…', 'Delete']);
  await view.press('ArrowDown', 'Enter');
  assert.deepEqual([await calls(), await view.popups()], [[['run', { id: 'kilo', debug: true }]], 0]);
  // With Current File the file's own configuration is the first choice, saved or not.
  await view.update(stateOf({ configurations: [config('Echo'), config('Main')], context: { id: 'main', name: 'Main' } })); await pick(false);
  assert.deepEqual(await view.rows(), ['0 Edit Configurations…', '-', 'Echo', '2 Main']);
  await view.press('Escape'); await page.evaluate(() => { ready = false; }); await pick(false);
  assert.equal(await view.popups(), 0, 'nothing without a trusted project');
  assert.deepEqual(view.failures, []);
});

test('the Database mode names its rows after the script in front', { skip: runtime.skip }, async t => {
  const view = await open(t, stateOf(), { ready: false, script: 'notes.sql' }), { page } = view;
  assert.deepEqual(await page.evaluate(() => names), { off: false, run: "Run 'notes.sql'", debug: "Debug 'notes.sql'", coverage: "Run 'notes.sql' with Coverage", stop: 'Stop', context: 'notes.sql' });
  await page.evaluate(() => { script = undefined; widget.draw(); });
  assert.equal(await page.evaluate(() => names), undefined, 'the recorded names stay');
});
