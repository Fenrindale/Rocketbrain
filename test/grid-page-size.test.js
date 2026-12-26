'use strict';

// The sizes of a page of rows, and the window behind Custom… (docs/desktop-04970-grid-typing.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { gridOf, runtime } = require('./helpers/grid-page');
const { tablePage } = require('./helpers/live-table');

const options = { skip: runtime.skip, timeout: 60000 }, sql = 'select * from many';
const many = count => ['create table many(n integer primary key, label text)', `insert into many with recursive c(i) as (select 1 union all select i + 1 from c where i < ${count}) select i, 'row ' || i from c`];

/** A result of many rows, with its popup, and what the window of the workbench is asked and answers. */
async function sizesOf(t, { rows = 1300, settings = {}, isDesktop = true, service } = {}) {
  const made = await gridOf(t, sql, { before: many(rows), service }), { page, vscode, settled, host } = made, asked = [], fetched = [], saved = new Map(Object.entries(settings));
  let answer;
  vscode.commands = { getCommands: async () => isDesktop ? ['rocketbrain.desktop.pageSize'] : [], executeCommand: async (id, request) => { if (id === 'rocketbrain.desktop.pageSize') { asked.push(request); return answer; } } };
  vscode.window.showInputBox = async request => { asked.push(request); return answer; };
  vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => saved.has(key) ? saved.get(key) : fallback, update: async (key, value) => { saved.set(key, value); } });
  const read = host.fetchResultPage; host.fetchResultPage = function (record, skip, most, ...more) { fetched.push([skip, most]); return read.call(this, record, skip, most, ...more); };
  host.send(); await settled();
  const size = page.locator('#query-page-size'), menu = page.getByRole('menu', { name: 'Page Size' });
  const list = async () => { await size.click(); const found = await menu.locator('> *').evaluateAll(rows => rows.map(row => row.getAttribute('role') === 'separator' ? row.textContent || '-' : row.querySelector('.result-toolbar-menu-label').textContent + (row.getAttribute('aria-checked') === 'true' ? ' ✓' : '') + (row.disabled ? ' (disabled)' : ''))); await page.keyboard.press('Escape'); return found; };
  const choose = async (label, given) => { answer = given; await size.click(); await menu.getByRole(/^(?:Custom…|Set as Default|Count Rows)$/u.test(label) ? 'menuitem' : 'menuitemradio', { name: label, exact: true }).click(); await settled(); };
  return { ...made, asked, fetched, saved, size, list, choose, shown: async () => [await size.textContent(), await page.locator('#query-row-total').textContent(), await page.locator('#grid tbody tr:visible').count()] };
}

test('the list has the half, the size itself and its double among the sizes that are always there', options, async t => {
  const { list, choose, shown, asked, fetched, errors } = await sizesOf(t);
  // The button beside the page counts the rows, so the list has no row for it.
  const usual = ['Page Size', '10', '100', '250', '500 Default ✓', '1,000', 'All', 'Custom…', '-', 'Set as Default'];
  assert.deepEqual(await list(), usual);
  await choose('Custom…', { size: 37 });
  assert.deepEqual(asked, [{ size: 500, standard: 500 }]);
  // The rows on hand hold the page, so nothing is read again.
  assert.deepEqual([await shown(), fetched], [['1-37 ▾', 'of 501+', 37], []]);
  assert.deepEqual(await list(), ['Page Size', '10', '18', '37 ✓', '74', '100', '500 Default', '1,000', 'All', 'Custom…', '-', 'Set as Default']);
  await choose('74');
  assert.deepEqual([(await shown())[0], (await list()).slice(1, 9)], ['1-74 ▾', ['10', '37', '74 ✓', '100', '148', '500 Default', '1,000', 'All']]);
  await choose('500 Default');
  assert.deepEqual(await list(), usual);
  assert.deepEqual(errors, []);
});

test('a size of its own counts for the next reading, and Cancel leaves the page as it is', options, async t => {
  const { choose, shown, fetched, page, settled, errors, list } = await sizesOf(t);
  await choose('Custom…', { size: 700 });
  assert.deepEqual([await shown(), fetched], [['1-700 ▾', 'of 701+', 700], [[0, 700]]]);
  await page.locator('#page-next').click(); await settled();
  assert.deepEqual([await shown(), fetched.at(-1)], [['701-1,300 ▾', 'of 1,300', 600], [700, 700]]);
  await choose('Custom…', undefined);
  assert.deepEqual([(await shown())[0], fetched.length], ['701-1,300 ▾', 2]);
  // Without a limit all rows are read, and the window shows the default size beside the empty tick box. All has no half and no double, and
  // the list counts the rows, because no button beside it does.
  await choose('Custom…', { size: 0 });
  assert.deepEqual([await shown(), await list()], [['1,300 rows ▾', '', 1300], ['Count Rows (disabled)', '-', 'Page Size', '10', '100', '500 Default', '1,000', 'All ✓', 'Custom…', '-', 'Set as Default']]);
  assert.deepEqual(errors, []);
});

test('a page longer than one reading goes on behind the rows that were read, and so does All', options, async t => {
  const { choose, shown, fetched, page, settled, list, errors } = await sizesOf(t, { rows: 1500, service: { mostRows: 900 } }), next = page.locator('#page-next');
  await choose('Custom…', { size: 2147483647 });
  assert.deepEqual([await shown(), fetched], [['1-900 ▾', 'of 901+', 900], [[0, 900]]]);
  // Its double is no size.
  assert.deepEqual((await list()).slice(1, 8), ['10', '100', '500 Default', '1,000', '1,073,741,823', '2,147,483,647 ✓', 'All']);
  await next.click(); await settled();
  assert.deepEqual([await shown(), fetched.at(-1)], [['901-1,500 ▾', 'of 1,500', 600], [900, 900]]);
  await choose('All');
  assert.deepEqual([await shown(), await next.isEnabled(), (await list()).at(-4)], [['1-900 ▾', 'of 1,500', 900], true, 'All ✓']);
  await next.click(); await settled();
  assert.deepEqual([await shown(), await next.isDisabled(), fetched.slice(-2)], [['901-1,500 ▾', 'of 1,500', 600], true, [[0, 900], [900, 900]]]);
  await page.locator('#query-page-first').click(); await settled();
  await page.locator('#query-page-last').click(); await settled();
  assert.deepEqual(await shown(), ['601-1,500 ▾', 'of 1,500', 900]);
  assert.deepEqual(errors, []);
});

for (const rows of [900, 12000]) test(`the pages divide what a local filter leaves of ${rows} rows on hand`, options, async t => {
  const { page, choose, shown, fetched, errors } = await sizesOf(t, { rows, service: { mostRows: 20000 } }), popup = page.locator('#result-local-filter-popup');
  await choose('All'); fetched.length = 0; await choose('100');
  assert.deepEqual([(await shown()).slice(0, 2), fetched], [['1-100 ▾', `of ${rows.toLocaleString('en-US')}`], []]);
  const filter = async text => { await popup.locator('#result-local-filter-search').fill(text); await popup.locator('#result-local-filter-select-all').check(); };
  const first = () => page.locator('#grid tbody tr[data-result-row-index]:visible td:nth-child(3)').first().textContent();
  await page.locator('#grid .result-local-filter-icon').nth(1).click();
  // A row of the last page is seen at once.
  await filter(`row ${rows - 1}`);
  assert.deepEqual([await shown(), await first()], [['1 row ▾', '', 1], `row ${rows - 1}`]);
  await page.locator('#result-local-filter-select-all').uncheck();
  await filter('5');
  const found = Array.from({ length: rows }, (_, at) => String(at + 1)).filter(number => number.includes('5'));
  assert.deepEqual([(await shown()).slice(0, 2), await first()], [['1-100 ▾', `of ${found.length.toLocaleString('en-US')}`], 'row 5']);
  await page.keyboard.press('Escape');
  await page.locator('#page-next').click();
  assert.deepEqual([(await shown())[0], await first()], ['101-200 ▾', `row ${found[100]}`]);
  assert.deepEqual([fetched, errors], [[], []]);
});

test('the tab of a table reads as many rows again for a new condition', options, async t => {
  const { page, host, record, errors, settled, enter } = await tablePage(t), asked = [];
  host.vscode.commands = { getCommands: async () => ['rocketbrain.desktop.pageSize'], executeCommand: async (id, request) => { if (id === 'rocketbrain.desktop.pageSize') { asked.push(request); return { size: 17 }; } } };
  host.vscode.workspace.getConfiguration = () => ({ get: (_key, fallback) => fallback });
  const rows = async () => [await page.locator('#query-page-size').textContent(), await page.locator('#grid tbody tr:visible').count(), record.result.rows.length];
  await page.locator('#query-page-size').click();
  await page.getByRole('menuitem', { name: 'Custom…', exact: true }).click(); await settled();
  assert.deepEqual([asked, await rows()], [[{ size: 500, standard: 500 }], ['1-17 ▾', 17, 17]]);
  await page.locator('#table-where').click(); await enter('n > 3'); await settled();
  assert.deepEqual([await rows(), await page.locator('#grid tbody tr').first().locator('td').nth(1).textContent()], [['1-17 ▾', 17, 17], '4']);
  assert.deepEqual(errors, []);
});

test('Set as Default keeps any size, and what is no size is not kept', options, async t => {
  const { choose, saved, host, record, list, shown, errors, vscode, settled } = await sizesOf(t);
  await choose('Custom…', { size: 37 });
  await choose('Set as Default');
  assert.equal(saved.get('dataEditor.pageSize'), 37);
  assert.equal(host.dataEditorPreferences().pageSize, 37);
  assert.deepEqual([await list(), (await shown())[0]], [['Page Size', '10', '18', '37 Default ✓', '74', '100', '500', '1,000', 'All', 'Custom…', '-', 'Set as Default'], '1-37 ▾']);
  // All is a default as well. Then it stands behind All, and a result that opens next shows every row that was read.
  await choose('All');
  await choose('Set as Default');
  assert.deepEqual([saved.get('dataEditor.pageSize'), host.dataEditorPreferences().pageSize, (await list()).slice(2)], [0, 0, ['Page Size', '10', '100', '500', '1,000', 'All Default ✓', 'Custom…', '-', 'Set as Default']]);
  await choose('100');
  assert.deepEqual((await list()).slice(0, 8), ['Page Size', '10', '50', '100 ✓', '200', '500', '1,000', 'All Default']);
  for (const wrong of [-5, 2.5, 2147483648, '37', undefined]) {
    saved.set('dataEditor.pageSize', wrong);
    assert.equal(host.dataEditorPreferences().pageSize, 500, String(wrong));
  }
  // The settings file cannot always be written, as with an error in it. The list then shows the default that still counts.
  const told = [];
  saved.set('dataEditor.pageSize', 500); host.send(); await settled();
  vscode.window.showErrorMessage = message => { told.push(message); };
  vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => saved.has(key) ? saved.get(key) : fallback, update: async () => { throw Error('The settings file has errors.'); } });
  await choose('Set as Default');
  assert.deepEqual([(await list()).slice(0, 8), told], [['Page Size', '10', '50', '100 ✓', '200', '500 Default', '1,000', 'All'], ['Rocketbrain: The settings file has errors.']]);
  assert.equal(record.closing, undefined);
  assert.deepEqual(errors, []);
});

test('the list opens on its first row, and a letter goes to the row that begins with it', options, async t => {
  const { size, page, shown, list, choose, errors } = await sizesOf(t), row = () => page.evaluate(() => document.activeElement.querySelector('.result-toolbar-menu-label')?.textContent);
  await size.click();
  assert.equal(await row(), '10');
  // The same letter goes round. Letters that follow each other are one beginning, and after a while a letter is the first one again.
  for (const [key, label] of [['1', '100'], ['1', '1,000'], ['1', '10'], ['0', '10'], ['0', '100'], ['5', '500 Default'], ['x', '500 Default'], ['a', 'All']]) { await page.keyboard.press(key); assert.equal(await row(), label, key); }
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /1,300 rows/u.test(document.getElementById('query-page-size').textContent));
  assert.equal((await shown())[0], '1,300 rows ▾');
  assert.deepEqual(errors, []);
});

test('a result that is closed while the window asks gets no answer', options, async t => {
  const { choose, host, record, vscode, errors, page } = await sizesOf(t), told = [];
  const command = vscode.commands.executeCommand; vscode.commands.executeCommand = async (...values) => { const answer = await command(...values); host.history = host.history.filter(item => item !== record); return answer; };
  const post = host.panelView.webview.postMessage; host.panelView.webview.postMessage = data => { told.push(data.type); return post(data); };
  await choose('Custom…', { size: 37 });
  assert.deepEqual([told.filter(type => type === 'pageSize'), await page.locator('#query-page-size').textContent(), errors], [[], '1-500 ▾', []]);
});

test('outside Desktop a field at the top asks for the size', options, async t => {
  const { choose, shown, asked, errors } = await sizesOf(t, { isDesktop: false });
  await choose('Custom…', ' 37 ');
  const [{ title, value, validateInput }] = asked;
  assert.deepEqual([title, value, (await shown())[0]], ['Change Page Size', '500', '1-37 ▾']);
  assert.deepEqual(['1', '2147483647', '', '0', 'x', '2147483648', '1.5'].map(text => validateInput(text) === undefined), [true, true, true, false, false, false, false]);
  await choose('Custom…', '');
  assert.equal((await shown())[0], '1,300 rows ▾', 'an empty field reads all rows');
  assert.deepEqual(errors, []);
});

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
test('Change Page Size takes whole numbers from 1 to 2147483647, or no limit', options, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  await page.setContent(`<style>:root{--vscode-foreground:#dfe1e5;--vscode-focusBorder:#3574f0;--vscode-input-border:#4e5157;--vscode-inputValidation-errorBorder:#be1100;--vscode-editorWidget-background:#2b2d30}body{margin:0;font:13px Segoe UI}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench" style="height:500px"></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainDatabaseDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  await page.evaluate(() => { window.commands = {}; made.connectDatabaseDialogs({ dialogs: { root: document.querySelector('.monaco-workbench'), closeDialog: undefined }, run: async () => undefined, command: (id, run) => { commands[id] = run; }, fail: error => { throw error; } }); });
  const ask = request => page.evaluate(value => { window.answer = 'open'; void commands['rocketbrain.desktop.pageSize'](value).then(given => { window.answer = given ?? 'cancelled'; }); }, request);
  const dialog = page.locator('.rb-gitd'), field = dialog.locator('input[type=text]'), limit = dialog.locator('input[type=checkbox]'), ok = dialog.locator('.rb-dialog-primary'), answer = () => page.evaluate(() => window.answer);
  const red = () => field.evaluate(input => getComputedStyle(input).borderColor === 'rgb(190, 17, 0)');
  await ask({ size: 37, standard: 500 }); await dialog.waitFor();
  assert.deepEqual([await dialog.locator('.rb-dialog-title').textContent(), Math.round((await dialog.boundingBox()).width), await dialog.locator('.rb-dialog-choice').textContent(), await dialog.locator('.rb-dialog-actions button').allTextContents()], ['Change Page Size', 257, 'Limit page size to', ['OK', 'Cancel']]);
  // The present size is chosen, so that the first digit takes its place.
  assert.deepEqual([await limit.isChecked(), await field.inputValue(), await page.evaluate(() => String(document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)))], [true, '37', '37']);
  const [box, frame, row] = [await field.boundingBox(), await dialog.boundingBox(), await dialog.locator('.rb-dialog-choice').boundingBox()];
  assert.ok(box.x + box.width <= frame.x + frame.width && box.x >= row.x + row.width && Math.abs(box.y + box.height / 2 - row.y - row.height / 2) < 3, 'the field stands behind the words, on their line');
  for (const [text, isGood] of [['0', false], ['12a', false], ['', false], ['-4', false], ['2147483648', false], ['1', true], ['2147483647', true]]) {
    await field.fill(text);
    assert.deepEqual([await red(), await ok.isDisabled(), await field.getAttribute('aria-invalid')], [!isGood, !isGood, String(!isGood)], text);
  }
  await field.fill('0'); await page.keyboard.press('Enter');
  assert.equal(await answer(), 'open', 'Enter does not take it');
  // Without a limit the field is out of use, whatever stands in it.
  await limit.click();
  assert.deepEqual([await field.isDisabled(), await ok.isDisabled(), await red()], [true, false, false]);
  await ok.click(); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await answer(), { size: 0 });
  // A grid without a limit opens it that way, with the default size in the field.
  await ask({ size: 0, standard: 500 }); await dialog.waitFor();
  assert.deepEqual([await limit.isChecked(), await field.isDisabled(), await field.inputValue()], [false, true, '500']);
  await limit.click(); await field.fill('120'); await page.keyboard.press('Enter'); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await answer(), { size: 120 });
  await ask({ size: 500, standard: 500 }); await dialog.waitFor(); await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
  assert.equal(await answer(), 'cancelled');
});
