'use strict';

// The Build tool window (desktop/workbench/rocketbrainBuildWindow.ts) in a browser, told by hand what src/java/build-window.js tells it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#2b2d30', descriptionForeground: '#868a91', disabledForeground: '#5a5d63', focusBorder: '#3574f0', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#393b40',
  'editorError-foreground': '#f75464', 'editorWarning-foreground': '#f2c55c', errorForeground: '#f75464', 'toolbar-hoverBackground': '#393b40' };

async function open(t, saved = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 240 }, locale: 'en-US' }), failures = [], css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  page.on('pageerror', error => failures.push(String(error)));
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:absolute;inset:0;display:flex;flex-direction:column"><div class="part"><div class="title" style="display:flex;height:40px"><span class="title-label">Build</span><span><button id="options"></button></span></div></div><div class="pane" style="flex:1;position:relative"><div class="pane-body" style="position:absolute;inset:0"></div></div></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainBuildWindow'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts'; export { consoleFolding } from './rocketbrainConsoleFolds';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'made', write: false }).outputFiles[0].text });
  await page.evaluate(saved => {
    const root = document.querySelector('.monaco-workbench'), store = new Map(Object.entries(saved)); window.commands = {}; window.seen = { ran: [], opened: [], notes: [], shown: [], used: 0, hidden: 0, store };
    window.build = made.connectBuild({ root, run: async (id, ...args) => { seen.ran.push([id, ...args]); }, command: (id, run) => { commands[id] = run; return { dispose() {} }; }, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); },
      pane: () => document.querySelector('.pane'), used: () => { seen.used++; }, changed: () => build.update(document.querySelector('#options'), true), note: (severity, message) => seen.notes.push([severity, message]), say: error => { throw error; },
      open: async (place, keep) => { seen.opened.push([place.uri, place.line, place.column, keep]); }, show: async focus => { seen.shown.push(focus); }, hide: () => { seen.hidden++; }, settings: () => seen.ran.push(['settings']), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) });
  }, saved);
  await page.evaluate(() => build.update(document.querySelector('#options'), true)); t.after(() => assert.deepEqual(failures, []));
  const rows = () => page.locator('.rb-gitw-row').evaluateAll(list => list.map(row => [...row.children].filter(part => !part.matches('.rb-gitw-twisty, .rb-gitw-icon')).map(part => part.textContent).join('|')));
  return { page, rows, tell: event => page.evaluate(event => commands['rocketbrain.desktop.buildWindow'](event), event), seen: name => page.evaluate(name => seen[name], name), text: () => page.locator('.rb-bw-line').allTextContents(), button: name => page.getByRole('button', { name, exact: true }),
    picked: () => page.locator('.rb-gitw-row[aria-selected="true"]').getAttribute('data-key'), menu: () => page.locator('[role^="menuitem"]').evaluateAll(list => list.map(item => `${item.getAttribute('aria-disabled') === 'true' || item.disabled ? '-' : '+'}${item.querySelector('span:not([class*="codicon"])')?.textContent ?? item.textContent}`)),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const noon = new Date(2026, 11, 16, 11, 46).getTime();
const files = [{ uri: 'file:///a/Broken.java', name: 'Broken.java', folder: 'src\\demo', problems: [{ severity: 'warning', text: 'stop() has been deprecated', line: 6, column: 3 }, { severity: 'error', text: 'Type mismatch', line: 7, column: 21 }, { severity: 'error', text: 'missing cannot be resolved\n  symbol: missing', line: 8, column: 16 }] },
  { uri: 'file:///a/Broken2.java', name: 'Broken2.java', folder: 'src\\demo', problems: [{ severity: 'error', text: 'Type mismatch too', line: 3, column: 31 }] }];

test('times, counts and the sentence at the end', () => {
  const module = { exports: {} }; new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(workbenchDir, 'rocketbrainBuildWindow.ts')], bundle: true, format: 'cjs', write: false }).outputFiles[0].text)(module, module.exports, require);
  const { buildTime, buildMoment, buildCounts, buildSummary } = module.exports;
  assert.deepEqual([149, 1876, 14701, 83000, 7384000].map(buildTime), ['149 ms', '1 sec, 876 ms', '14 sec, 701 ms', '1 min, 23 sec', '2 hr, 3 min']);
  assert.match(buildMoment(noon, 'en-US'), /^2026-12-16 11:46\sAM$/u); assert.equal(buildCounts(files), '3 errors, 1 warning');
  const build = { started: 0, ended: 1876, files: [] };
  assert.equal(buildSummary({ ...build, state: 'succeeded' }), 'Build completed successfully in 1 sec, 876 ms'); assert.equal(buildSummary({ ...build, state: 'errors', files }), 'Build completed with 3 errors and 1 warning in 1 sec, 876 ms');
  assert.equal(buildSummary({ ...build, state: 'succeeded', files: [{ ...files[0], problems: files[0].problems.slice(0, 1) }] }), 'Build completed successfully with 1 warning in 1 sec, 876 ms'); assert.equal(buildSummary({ ...build, state: 'failed' }), 'Build failed in 1 sec, 876 ms');
});

test('a build that finds errors: the window, its rows and their texts', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, rows, tell, seen, text, button, picked } = r;
  assert.equal(await page.locator('.rb-gitw-blank').isVisible(), true);
  await tell({ type: 'start', id: 1, title: 'shop', kind: 'build', started: Date.now() }); await tell({ type: 'write', id: 1, lines: [{ text: 'Compiling what has changed in shop' }] });
  assert.deepEqual(await rows(), ['shop: running…|0 sec']); assert.deepEqual(await text(), ['Compiling what has changed in shop']); assert.equal(await seen('used'), 1); assert.deepEqual(await seen('shown'), []);
  assert.deepEqual([await button('Rerun \'Build\'').isDisabled(), await button('Stop').isDisabled(), await page.locator('.rb-bw-bar').isVisible(), await page.locator('.rb-bw-live').count()], [true, false, true, 1]); await r.shot('build-running');
  await button('Stop').click(); assert.deepEqual(await seen('ran'), [['rocketbrain.java.build.stop']]);
  await page.evaluate(([noon]) => { const start = noon - 1876; commands['rocketbrain.desktop.buildWindow']({ type: 'start', id: 2, title: 'shop', kind: 'build', started: start }); }, [noon]);
  await tell({ type: 'write', id: 2, lines: [{ text: 'Compiling what has changed in shop' }] }); await tell({ type: 'end', id: 2, state: 'errors', ended: noon, files, showError: true, notify: true });
  const list = await rows(); assert.match(list[0], /^shop: build failed\|At 2026-12-16 [^|]*11:46[^|]* with 3 errors, 1 warning\|1 sec, 876 ms$/u);
  assert.deepEqual(list.slice(1), ['Broken.java|src\\demo 2 errors, 1 warning', 'stop() has been deprecated|:6', 'Type mismatch|:7', 'missing cannot be resolved|:8', 'Broken2.java|src\\demo 1 error']);
  assert.equal(await page.locator('.rb-terminal-tab').count(), 1, 'the next build takes the same tab');
  // The first error is chosen and opened. The window comes up without the focus.
  assert.equal(await picked(), 'file\0file:///a/Broken.java\x001'); assert.deepEqual(await text(), ['java: Type mismatch']); assert.deepEqual(await seen('shown'), [false]); assert.deepEqual(await seen('opened'), [['file:///a/Broken.java', 7, 21, false]]);
  assert.deepEqual(await seen('notes'), [[3, 'Build completed with 3 errors and 1 warning in 1 sec, 876 ms']]); await r.shot('build-errors');
  await page.locator('.rb-gitw-row').nth(1).click(); assert.deepEqual(await text(), ['java: stop() has been deprecated', 'java: Type mismatch', 'java: missing cannot be resolved', '  symbol: missing']);
  await page.locator('.rb-gitw-row').first().click(); const log = await text(); assert.equal(log[0], 'Compiling what has changed in shop'); assert.match(log.at(-1), /^2026-12-16 .*11:46.* - Build completed with 3 errors and 1 warning in 1 sec, 876 ms$/u); await r.shot('build-log');
  assert.equal(await page.locator('.rb-bw-bold').count(), 1);
  // From problem to problem, into the closed file as well.
  await page.evaluate(() => { seen.opened.length = 0; }); await page.keyboard.press('Control+Alt+ArrowUp'); assert.equal(await picked(), 'file\0file:///a/Broken2.java\x000');
  await page.keyboard.press('Control+Alt+ArrowUp'); assert.deepEqual(await seen('opened'), [['file:///a/Broken2.java', 3, 31, true], ['file:///a/Broken.java', 8, 16, true]]);
  await page.keyboard.press('F4'); assert.deepEqual((await seen('opened')).at(-1), ['file:///a/Broken.java', 8, 16, false]);
});

test('errors of a build for tests that run again by themselves leave the window as it is', { skip: runtime.skip }, async t => {
  const { rows, tell, seen } = await open(t);
  await tell({ type: 'start', id: 1, title: 'shop', kind: 'build', started: noon }); await tell({ type: 'end', id: 1, state: 'errors', ended: noon, files, showError: true, notify: true, quiet: true });
  assert.deepEqual([await seen('shown'), await seen('opened'), (await seen('notes')).length], [[], [], 1]); assert.match((await rows())[0], /^shop: build failed/u);
});

test('menus, filters, pinned tabs and what stays for the next time', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, rows, tell, text, button, seen } = r;
  const build = async (id, state, own) => { await page.evaluate(([id, started]) => commands['rocketbrain.desktop.buildWindow']({ type: 'start', id, title: 'shop', kind: 'rebuild', started }), [id, noon - 200]); await tell({ type: 'end', id, state, ended: noon, files: own, notify: false }); };
  await build(1, 'errors', files); assert.deepEqual(await seen('notes'), []); assert.match((await rows())[0], /^shop: rebuild failed/u); assert.deepEqual(await seen('opened'), [['file:///a/Broken.java', 7, 21, false]]);
  await page.locator('.rb-gitw-row').nth(3).click({ button: 'right' });
  assert.deepEqual(await r.menu(), ['+Rerun \'Build\'', '-Stop', '+Jump to Source', '+Exclude from Compile', '+Exclude from Validation', '+Show Warnings', '+Show Successful Steps', '+Previous Problem', '+Next Problem']); await r.shot('build-menu');
  // Nothing is asked, and the rows stay as they are. The row of the build has no file.
  const before = await rows(); for (const name of ['Compile', 'Validation']) { await page.getByRole('menuitem', { name: `Exclude from ${name}` }).click(); await page.locator('.rb-gitw-row').nth(3).click({ button: 'right' }); }
  assert.deepEqual(await rows(), before); assert.deepEqual((await seen('ran')).splice(-2), ['compile', 'validation'].map(from => ['rocketbrain.java.compiler.build', { action: 'exclude', from, uri: 'file:///a/Broken.java' }]));
  await page.keyboard.press('Escape'); await page.locator('.rb-gitw-row').first().click({ button: 'right' }); assert.deepEqual((await r.menu()).slice(3, 5), ['-Exclude from Compile', '-Exclude from Validation']);
  await page.keyboard.press('Escape'); await button('Filters').click(); assert.deepEqual(await r.menu(), ['+Show Warnings', '+Show Successful Steps']); await page.getByText('Show Warnings', { exact: true }).click();
  assert.deepEqual((await rows()).slice(1, 3), ['Broken.java|src\\demo 2 errors', 'Type mismatch|:7']); assert.equal(JSON.parse(await page.evaluate(() => seen.store.get('rocketbrain.workbench.buildWindow.v1'))).warnings, false);
  await button('Pin Tab').click(); await build(2, 'succeeded', []); assert.equal(await page.locator('.rb-terminal-tab').count(), 2); assert.match((await rows())[0], /^shop: rebuild finished\|At /u);
  await page.locator('.rb-terminal-tab').first().click(); assert.equal((await rows()).length, 5); // The pin of a pinned tab takes the pin off; then there is the cross.
  const shuts = () => page.locator('.rb-terminal-tab-close').evaluateAll(list => list.map(item => item.title)); assert.deepEqual(await shuts(), ['Unpin Tab', 'Close Tab']);
  await page.locator('.rb-terminal-tab-close').first().click(); assert.deepEqual(await shuts(), ['Close Tab', 'Close Tab']);
  await page.locator('.rb-terminal-tab-close').first().click(); assert.equal(await page.locator('.rb-terminal-tab').count(), 1); assert.equal((await rows()).length, 1);
  // The rows of the tab menu are about the tab under the mouse, and the chosen one stays.
  const option = name => page.evaluate(name => window.build.option(name), name), run = name => page.evaluate(name => commands['rocketbrain.desktop.buildTab.' + name](), name), chosen = () => page.locator('.rb-terminal-tab').evaluateAll(list => list.map(item => item.getAttribute('aria-selected') === 'true'));
  await button('Pin Tab').click(); await build(5, 'succeeded', []); assert.deepEqual([await chosen(), await option('many'), await option('pinned'), await option('loose')], [[false, true], true, false, true]);
  await page.locator('.rb-terminal-tab').first().click({ button: 'right' }); assert.deepEqual([await chosen(), await option('pinned'), await option('loose')], [[false, true], true, false]);
  await run('pin'); assert.deepEqual(await shuts(), ['Close Tab', 'Close Tab']); await run('next'); assert.deepEqual(await chosen(), [true, false]); await run('previous'); assert.deepEqual(await chosen(), [false, true]);
  await page.locator('.rb-terminal-tab').first().click({ button: 'right' }); await run('closeOthers'); assert.deepEqual([await chosen(), await option('any'), await option('many')], [[true], true, false]);
  await button('Clear All').click(); assert.deepEqual(await text(), []); await button('Soft-Wrap').click(); assert.equal(await page.locator('.rb-bw-text.rb-bw-wrap').count(), 1);
  await page.locator('.rb-terminal-tab-close').first().click(); assert.equal(await page.locator('.rb-gitw-blank').isVisible(), true); assert.equal(await seen('hidden'), 1);
  await page.evaluate(([started]) => commands['rocketbrain.desktop.buildWindow']({ type: 'start', id: 3, title: 'shop', kind: 'build', started }), [noon - 4]); await tell({ type: 'end', id: 3, state: 'succeeded', ended: noon, files: [], upToDate: true, notify: true });
  assert.match((await rows())[0], /^shop: build finished\|UP-TO-DATE at 2026-12-16/u); assert.deepEqual((await seen('notes')).at(-1), [1, 'Build completed successfully in 4 ms']);
  await page.evaluate(([started]) => commands['rocketbrain.desktop.buildWindow']({ type: 'start', id: 4, title: 'shop', kind: 'build', started }), [noon - 4]); await tell({ type: 'end', id: 4, state: 'failed', ended: noon, files: [], failure: 'The engine is not ready.' });
  assert.deepEqual((await rows()).slice(1), ['The engine is not ready.']); assert.deepEqual(await text(), ['The engine is not ready.']);
  // The reason stands in the log of the Java part only where the event says so: there is a link, and the row leads there as well.
  const link = page.locator('.rb-bw-text button'), opened = async () => (await seen('ran')).filter(([id]) => id === 'rocketbrain.java.build.log').length; assert.equal(await link.count(), 0); await page.locator('.rb-gitw-row').last().dblclick(); assert.equal(await opened(), 0);
  await page.evaluate(([started]) => commands['rocketbrain.desktop.buildWindow']({ type: 'start', id: 5, title: 'shop', kind: 'build', started }), [noon - 4]); await tell({ type: 'end', id: 5, state: 'failed', ended: noon, files: [], failure: 'sea was not compiled. The Java output has the reason.', log: true });
  assert.deepEqual([await text(), await link.allTextContents()], [['sea was not compiled. The Java output has the reason.'], ['Open Log']]); await r.shot('build-failed-log'); await link.click(); assert.equal(await opened(), 1); await page.locator('.rb-gitw-row').last().dblclick(); assert.equal(await opened(), 2);
});

const tasks = [{ id: '0:compileJava', path: ':compileJava', state: 'done', time: 751 }, { id: '0:classes', path: ':classes', state: 'done', time: 0 }, { id: '0:web:compileJava', path: ':web:compileJava', state: 'failed', time: 1410 }, { id: '0:web:processResources', path: ':web:processResources', state: 'noSource' }, { id: '0:testClasses', path: ':testClasses', state: 'upToDate' }, { id: '0:kt:compileKotlin', path: ':kt:compileKotlin', state: 'fromCache' }, { id: '0:breaks', path: ':breaks', state: 'failed', time: 18 }];
const found = [{ uri: 'file:///a/Main.java', step: '0:compileJava', name: 'Main.java', folder: 'src\\shop', problems: [{ severity: 'warning', text: '[deprecation] size() in Old\n    Old.size();', line: 5, column: 26, details: 'D:\\a\\Main.java:5: warning: [deprecation] size() in Old\n    Old.size();' }] },
  { uri: 'file:///a/Page.java', step: '0:web:compileJava', name: 'Page.java', folder: 'web\\src', problems: [{ severity: 'error', text: 'incompatible types', line: 4, column: 9, details: 'D:\\a\\Page.java:4: error: incompatible types' }] }];
const wrote = ['> Task :compileJava', 'D:\\a\\Main.java:5: warning: [deprecation] size() in Old', '    Old.size();', '1 warning', '', '> Task :classes', '> Task :web:compileJava FAILED', '', 'FAILURE: Build completed with 2 failures.', 'BUILD FAILED in 2s'].map(text => ({ text }));

test('a build of Gradle has its tasks as rows, with what was found below them', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, rows, tell, seen, text, button, picked } = r;
  await page.evaluate(([started]) => commands['rocketbrain.desktop.buildWindow']({ type: 'start', id: 1, title: 'shop', kind: 'build', started, steps: true }), [noon - 6890]);
  assert.match((await rows())[0], /^Build shop: running…\|/u);
  // They come while it runs.
  await tell({ type: 'steps', id: 1, steps: [{ id: '0:compileJava', path: ':compileJava', state: 'done' }] }); await tell({ type: 'steps', id: 1, steps: [{ id: '0:classes', path: ':classes', state: 'done' }, { id: '0:compileJava', path: ':compileJava', state: 'failed' }] });
  assert.deepEqual((await rows()).slice(1), [':compileJava', ':classes']);
  await tell({ type: 'write', id: 1, lines: wrote });
  await tell({ type: 'end', id: 1, state: 'errors', ended: noon, files: found, steps: tasks, reasons: [{ step: '0:breaks', text: 'The shelf is broken', details: "Execution failed for task ':breaks'.\n> The shelf is broken" }], showError: true, notify: true });
  const list = await rows(); assert.match(list[0], /^Build shop: failed\|At 2026-12-16 [^|]*11:46[^|]* with 2 errors, 1 warning\|6 sec, 890 ms$/u);
  // The one with an error is open, the one with a warning is not.
  assert.deepEqual(list.slice(1), [':compileJava|1 warning|751 ms', ':classes', ':web:compileJava|1 error|1 sec, 410 ms', 'Page.java|web\\src 1 error', 'incompatible types|:4', ':web:processResources', ':testClasses|UP-TO-DATE', ':kt:compileKotlin|FROM-CACHE', ':breaks|1 error|18 ms', 'The shelf is broken']);
  assert.equal(await picked(), 'file\0file:///a/Page.java\x000:web:compileJava\x000'); assert.deepEqual(await seen('opened'), [['file:///a/Page.java', 4, 9, false]]); assert.deepEqual(await text(), ['D:\\a\\Page.java:4: error: incompatible types']); await r.shot('gradle-errors');
  const icon = name => page.locator('.rb-gitw-row', { hasText: name }).first().locator('.rb-gitw-icon').getAttribute('class');
  for (const [name, wanted] of [[':compileJava', 'warning'], [':classes', 'check'], [':web:compileJava', 'error'], [':web:processResources', 'circle-slash'], [':testClasses', 'check'], [':breaks', 'error']]) assert.match(await icon(name), new RegExp('codicon-' + wanted + '(?: |$)', 'u'), name);
  const row = name => page.locator('.rb-gitw-text > span:text-is("' + name + '")');
  // A task has at the right what it wrote. Where that does not have its errors, they follow.
  await row(':compileJava').click(); assert.deepEqual(await text(), wrote.slice(0, 4).map(line => line.text)); assert.equal(await page.locator('.rb-bw-error').count(), 0);
  await row(':web:compileJava').click(); assert.deepEqual(await text(), ['> Task :web:compileJava FAILED', 'D:\\a\\Page.java:4: error: incompatible types']); assert.deepEqual(await page.locator('.rb-bw-error').allTextContents(), ['D:\\a\\Page.java:4: error: incompatible types']);
  await row(':classes').click(); assert.deepEqual(await text(), ['> Task :classes']);
  await row('The shelf is broken').click(); assert.deepEqual(await text(), ["Execution failed for task ':breaks'.", '> The shelf is broken']);
  // From problem to problem, into a closed task as well.
  await page.evaluate(() => { seen.opened.length = 0; }); await row(':classes').click(); await page.keyboard.press('Control+Alt+ArrowUp'); assert.equal(await picked(), 'file\0file:///a/Main.java\x000:compileJava\x000'); assert.deepEqual(await seen('opened'), [['file:///a/Main.java', 5, 26, true]]); assert.equal((await rows()).length, 13);
  assert.deepEqual((await seen('notes')).at(-1), [3, 'Build completed with 2 errors and 1 warning in 6 sec, 890 ms']);
  // The two filters.
  await button('Filters').click(); await page.getByText('Show Successful Steps', { exact: true }).click(); assert.deepEqual((await rows()).slice(1).filter(name => name.startsWith(':')).map(name => name.split('|')[0]), [':compileJava', ':web:compileJava', ':breaks']);
  assert.equal(JSON.parse(await page.evaluate(() => seen.store.get('rocketbrain.workbench.buildWindow.v1'))).passed, false);
  await button('Filters').click(); await page.getByText('Show Warnings', { exact: true }).click(); assert.deepEqual((await rows()).slice(1).filter(name => name.startsWith(':')).map(name => name.split('|')[0]), [':web:compileJava', ':breaks']);
});

test('the text folds the lines that the consoles fold, and has a menu of its own', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, tell, text, seen } = r, line = name => page.locator('.rb-bw-line', { hasText: name }).first(), fold = page.locator('.rb-bw-fold');
  // The rules may come after the window, which has its text folded by them then.
  const rules = (fold, asks) => page.evaluate(([fold, asks]) => { made.consoleFolding.connect({ rules: () => ({ fold, except: [], buffer: 1e6 }), ...asks && { ask: text => { seen.like = text; } } }); }, [fold, asks]);
  await tell({ type: 'start', id: 1, title: 'shop', kind: 'build', started: noon }); await tell({ type: 'write', id: 1, lines: ['java.lang.IllegalStateException: no shelf', '\tat org.gradle.One.run(One.java:1)', '\tat org.gradle.Two.run(Two.java:2)', '\tat shop.Main.main(Main.java:5)'].map(text => ({ text })) });
  assert.equal(await fold.count(), 0); await rules(['at org.gradle.']); assert.deepEqual(await page.locator('.rb-bw-line:visible').allTextContents(), ['java.lang.IllegalStateException: no shelf <2 internal lines>', '\tat shop.Main.main(Main.java:5)']); await r.shot('build-folds');
  await fold.click(); assert.equal(await line('org.gradle.Two').isVisible(), true); assert.equal(await fold.getAttribute('aria-expanded'), 'true'); await fold.click(); assert.equal(await line('org.gradle.Two').isVisible(), false);
  // What joins the lines later is folded with them.
  await tell({ type: 'write', id: 1, lines: [{ text: '\tat org.gradle.Three.run(Three.java:3)' }] }); assert.deepEqual(await fold.allTextContents(), [' <2 internal lines>', ' <1 internal line>']);
  // Without a window that asks for a rule there is none to make.
  await line('shop.Main').click({ button: 'right' }); assert.deepEqual(await r.menu(), ['+Compare with Clipboard', '-Fold Lines Like This', '+Clear All']); await page.keyboard.press('Escape');
  await rules(['at org.gradle.'], true); await line('shop.Main').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Fold Lines Like This' }).click(); assert.equal(await seen('like'), 'at shop.Main.main(Main.java:5)');
  await line('shop.Main').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Compare with Clipboard' }).click(); const [id, all] = (await seen('ran')).at(-1); assert.equal(id, 'rocketbrain.java.debugWindow.compare'); assert.ok(all.includes('org.gradle.Two') && all.includes('shop.Main'), 'the folded lines are compared as well');
  await line('shop.Main').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Clear All' }).click(); assert.deepEqual(await text(), []); assert.equal(await fold.count(), 0);
});

test('a Gradle build that went well, and one whose script fails', { skip: runtime.skip }, async t => {
  // What was stored before there were tasks says nothing about them.
  const r = await open(t, { 'rocketbrain.workbench.buildWindow.v1': JSON.stringify({ warnings: true, steps: false }) }), { page, rows, tell, text, seen, picked } = r;
  const start = id => page.evaluate(([id, started]) => commands['rocketbrain.desktop.buildWindow']({ type: 'start', id, title: 'shop', kind: 'rebuild', started, steps: true }), [id, noon - 200]);
  await start(1); await tell({ type: 'end', id: 1, state: 'succeeded', ended: noon, files: found.slice(0, 1), steps: tasks.slice(0, 2), showError: true, notify: true });
  assert.match((await rows())[0], /^Rebuild shop: successful\|At [^|]* with 1 warning\|200 ms$/u); assert.deepEqual((await rows()).slice(1), [':compileJava|1 warning|751 ms', ':classes']); assert.equal(await picked(), 'root'); assert.deepEqual(await seen('opened'), []); await r.shot('gradle-passed');
  await start(2); await tell({ type: 'end', id: 2, state: 'errors', ended: noon, files: [{ uri: 'file:///a/build.gradle', name: 'build.gradle', folder: '', problems: [{ severity: 'error', text: "Could not get unknown property 'nothing'", line: 24, column: 1, details: "A problem occurred evaluating root project 'shop'.\n> Could not get unknown property 'nothing'" }] }], steps: [], showError: true });
  assert.deepEqual((await rows()).slice(1), ['build.gradle|1 error', "Could not get unknown property 'nothing'|:24"]); assert.deepEqual(await seen('opened'), [['file:///a/build.gradle', 24, 1, false]]); assert.deepEqual(await text(), ["A problem occurred evaluating root project 'shop'.", "> Could not get unknown property 'nothing'"]);
  await start(3); await tell({ type: 'end', id: 3, state: 'errors', ended: noon, files: [], steps: [], reasons: [{ text: 'Could not resolve all files', details: 'Could not resolve all files\n> No cached version' }] });
  assert.deepEqual((await rows()).slice(1), ['Could not resolve all files']); assert.equal(await picked(), 'reason\x000'); assert.deepEqual(await text(), ['Could not resolve all files', '> No cached version']);
  await start(4); await tell({ type: 'end', id: 4, state: 'cancelled', ended: noon, files: [], steps: tasks.slice(0, 1) }); assert.match((await rows())[0], /^Rebuild shop: cancelled\|/u); assert.deepEqual((await rows()).slice(1), [':compileJava|751 ms']);
});
