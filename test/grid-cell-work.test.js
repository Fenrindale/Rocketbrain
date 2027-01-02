'use strict';

// What one cell asks for: the rest of its value, the values of the table it leads to, a file, and another cell beside it
// (docs/desktop-05970-data-editor.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cellText, compareCells } = require('../src/cell-files');
const { LiveGrid } = require('../src/live-grid');
const { missing, openDatabase } = require('./helpers/engine-database');
const { gridOf, runtime } = require('./helpers/grid-page');

const options = { skip: runtime.skip, timeout: 60000 };

test('a file is words or bytes, and what is neither or too large is refused', () => {
  assert.equal(cellText(Buffer.from('\ufeff한글\r\nb'), false), '한글\r\nb');
  assert.equal(cellText(Buffer.from('\ufeffab', 'utf16le'), false), 'ab');
  assert.equal(cellText(Buffer.from([0, 255, 16]), true), '0x00ff10');
  assert.throws(() => cellText(Buffer.from([0xc3, 0x28]), false, 'a.bin'), /^Error: a\.bin is not a text in UTF-8 or UTF-16\.$/u);
  assert.throws(() => cellText(Buffer.from('a\0b'), false, 'a.bin'), /not a text/u);
  assert.throws(() => cellText({ length: 2000000 }, true, 'a.bin'), /a\.bin has 2000\.0 kB\. .* at most 450\.0 kB/u);
});

test('two values stand beside each other, each with its own text', async () => {
  let provider; const ran = [];
  const vscode = { workspace: { registerTextDocumentContentProvider: (_scheme, given) => { assert.equal(provider, undefined, 'one for all'); provider = given; } }, Uri: { from: parts => parts }, commands: { executeCommand: async (...args) => { ran.push(args); } } };
  await compareCells(vscode, [{ name: 'a, row 1', text: 'one' }, { name: 'b/c, row 2', text: 'two' }]);
  await compareCells(vscode, [{ name: 'a, row 1', text: 'three' }, { name: 'a, row 2', text: '' }]);
  assert.deepEqual(ran.map(([id, left, right, title]) => [id, left.path, provider.provideTextDocumentContent(left), right.path, provider.provideTextDocumentContent(right), title]),
    [['vscode.diff', '/a, row 1', 'one', '/b_c, row 2', 'two', 'a, row 1 ↔ b/c, row 2'], ['vscode.diff', '/a, row 1', 'three', '/a, row 2', '', 'a, row 1 ↔ a, row 2']]);
});

/** A grid without a page, on a real database. */
async function bareGrid(query, service, dialect, sql, run = {}) {
  const shown = { history: [], editState(id, patch) { Object.assign(shown.history.find(item => item.id === id), patch); }, logStatement: () => () => {}, forgetCount() {}, async reloadResult() {} };
  const grid = new LiveGrid({ results: shown, withSession: (id, action) => action(id, service), ask: async () => true }), console = { service, sessionId: 'a', dialect, sql, current() {} };
  const result = await service.query(sql, { sessionId: 'a', reads: { valueBytes: 4 }, ...run });
  await grid.describe(console, result); shown.history.push({ id: 1, result }); grid.bind(1, console);
  const record = shown.history[0], at = name => record.result.edit.columns.findIndex(column => column.name.toLowerCase() === name);
  return { grid, record, at, load: (row, name) => grid.loadCell(1, { modelId: record.result.edit.modelId, rowId: record.result.edit.rowIds[row], column: at(name) }), offer: (name, text) => grid.referenced(1, { modelId: record.result.edit.modelId, column: at(name), text }) };
}

for (const engine of ['sqlite', 'postgresql', 'h2', 'hsqldb', 'derby', 'duckdb']) test(`${engine}: the rest of a value comes from its own row, and a foreign key offers what it may have`, { skip: engine === 'sqlite' ? false : missing(engine), timeout: 180000 }, async t => {
  const { query, service, run } = engine === 'sqlite' ? await (async () => { const made = await require('./helpers/live-console').consoleOf(t); return { service: made.service, query: sql => made.service.query(sql, { sessionId: 'a', allowUnboundedDml: true }), run: async sql => { for (const one of sql.split(';')) if (one.trim()) await made.service.query(one, { sessionId: 'a', allowUnboundedDml: true }); } }; })() : await openDatabase(t, engine);
  const words = ['derby', 'hsqldb'].includes(engine) ? 'varchar(200)' : 'text';
  await run(`create table shelf2(id integer not null primary key, label ${words}); create table book2(a integer not null, b integer not null, title ${words}, note ${words}, shelf_id integer references shelf2(id), primary key(a, b))`);
  for (const [id, label] of [[1, 'low'], [12, 'mid'], [125, 'high'], [3, 'top']]) await query(`insert into shelf2 values (${id}, '${label}')`);
  await query("insert into book2 values (1, 1, 'first title', 'n1', 1)"); await query("insert into book2 values (1, 2, 'second title', 'note of two', 12)");
  const { record, load, offer, at } = await bareGrid(query, service, engine, 'select note, b, title, a, shelf_id from book2 order by b');
  if (engine === 'duckdb' && !record.result.edit?.canEdit) { t.diagnostic('DuckDB names no table for this query'); return; }
  assert.deepEqual([record.result.rows[1][at('title')], record.result.cut.length], ['seco', 3]);
  const { edit } = record.result;
  await load(1, 'title');
  assert.deepEqual([record.result.rows.map(row => row[at('title')]), record.result.rows[1][at('note')], record.result.cut.length, record.result.edit === edit], [['firs', 'second title'], 'note', 2, true]);
  await load(1, 'title');
  await load(1, 'note'); await load(0, 'title');
  assert.deepEqual([record.result.rows[1][at('note')], record.result.rows[0][at('title')], record.result.cut], ['note of two', 'first title', undefined]);
  assert.deepEqual(await offer('title', ''), []);
  if (edit.columns[at('shelf_id')].foreignKey) assert.deepEqual([await offer('shelf_id', ''), await offer('shelf_id', '12'), await offer('shelf_id', '9')], [['1', '3', '12', '125'], ['12', '125'], []]);
  else t.diagnostic(`${engine} does not tell the foreign key of a console result`);
  // Only a part of the key is there: the row is not guessed.
  const part = await bareGrid(query, service, engine, 'select a, title from book2 order by b');
  await assert.rejects(part.load(1, 'title'), /no primary key that finds its row/u);
  // The row went away meanwhile.
  const gone = await bareGrid(query, service, engine, 'select * from book2 order by b');
  await query('delete from book2 where b = 2');
  await assert.rejects(gone.load(1, 'title'), /changed or deleted/u);
});

const menuOf = page => page.locator('#result-cell-menu');
const openMenu = async (page, cell) => { await cell.click({ button: 'right' }); await menuOf(page).waitFor(); return menuOf(page); };

test('Load Full Cell stands in the menu of a cut value, puts the whole one there, and the cell can be changed then', options, async t => {
  const { page, cell, record, settled, errors, host, state } = await gridOf(t, 'select * from long', { before: ['create table long(id integer primary key, body text, short text)', "insert into long values (1, printf('%.*c', 300000, 'x') || 'end', 's')"] });
  assert.equal(record.result.cut.length, 1);
  let menu = await openMenu(page, cell(1, 3));
  assert.equal(await menu.getByRole('menuitem', { name: 'Load Full Cell' }).count(), 0);
  await page.keyboard.press('Escape');
  menu = await openMenu(page, cell(1, 2));
  await menu.getByRole('menuitem', { name: 'Load Full Cell' }).click();
  for (let round = 0; round < 50 && record.result.cut; round++) await page.waitForTimeout(40);
  await settled();
  assert.deepEqual([record.result.cut, record.result.rows[0][1].length, record.result.rows[0][1].endsWith('end')], [undefined, 300003, true]);
  menu = await openMenu(page, cell(1, 2));
  assert.equal(await menu.getByRole('menuitem', { name: 'Load Full Cell' }).count(), 0);
  assert.equal(await menu.getByRole('menuitem', { name: 'Load File…' }).isDisabled(), false);
  await page.keyboard.press('Escape');
  assert.deepEqual([errors, host.history.length, (await state()).isEditing], [[], 1, false]);
});

test('Load File… puts the text or the bytes of a file into the cell as a change that waits for Submit', options, async t => {
  const { page, cell, vscode, settled, service, errors, record } = await gridOf(t, 'select * from kept order by id', { before: ['create table kept(id integer primary key, body text, raw blob, n integer)', "insert into kept values (1, 'a', x'01', 5)"] });
  let bytes = Buffer.from('from a file\n한글');
  vscode.window.showOpenDialog = async () => [{ fsPath: 'C:\\x\\a.txt' }];
  vscode.workspace.fs = { stat: async () => ({ size: bytes.length }), readFile: async () => bytes };
  const choose = async column => { const menu = await openMenu(page, cell(1, column)); await menu.getByRole('menuitem', { name: 'Load File…' }).click(); await page.waitForTimeout(150); await settled(); };
  await choose(2);
  bytes = Buffer.from([0, 255, 16]);
  await choose(3);
  const menu = await openMenu(page, cell(1, 4));
  assert.equal(await menu.getByRole('menuitem', { name: 'Load File…' }).isDisabled(), true, 'a number takes no file');
  await page.keyboard.press('Escape');
  const read = async () => { for (;;) { try { return (await service.query('select body, hex(raw) from kept', { sessionId: 'a' })).rows[0]; } catch (error) { if (error.code !== 'ROCKETBRAIN_SESSION_BUSY') throw error; await page.waitForTimeout(20); } } };
  assert.deepEqual(await read(), ['a', '01']);
  await page.locator('#output-submit').click();
  for (let round = 0; round < 50 && (await read())[1] === '01'; round++) await page.waitForTimeout(40);
  for (let round = 0; round < 50 && record.editBusy; round++) await page.waitForTimeout(40);
  await settled();
  assert.deepEqual([await read(), errors], [['from a file\n한글', '00FF10'], []]);
});

test('Compare Cells stands in the menu while two cells are chosen', options, async t => {
  const { page, cell, vscode, settled, errors } = await gridOf(t, "select 1 as a, 'x' as b union all select 2, 'y'"), ran = [], texts = [];
  vscode.workspace.registerTextDocumentContentProvider = (_scheme, provider) => { texts.push(provider); };
  vscode.Uri.from = parts => parts; vscode.commands.executeCommand = async (...args) => { if (args[0] === 'vscode.diff') ran.push(args); };
  let menu = await openMenu(page, cell(1, 1));
  assert.equal(await menu.getByRole('menuitem', { name: 'Compare Cells' }).count(), 0);
  await page.keyboard.press('Escape');
  await cell(1, 2).click(); await cell(2, 2).click({ modifiers: ['Shift'] });
  menu = await openMenu(page, cell(2, 2));
  await menu.getByRole('menuitem', { name: 'Compare Cells' }).click(); await page.waitForTimeout(100); await settled();
  assert.deepEqual([ran.map(([, left, right, title]) => [texts[0].provideTextDocumentContent(left), texts[0].provideTextDocumentContent(right), title]), errors], [[['x', 'y', 'b, row 1 ↔ b, row 2']], []]);
});

test('a foreign key offers values of its table that no row on the page has', options, async t => {
  const { page, cell, settled, errors, service, record } = await gridOf(t, 'select * from lent order by id', { before: ['create table place(name text primary key)', "insert into place values ('attic'), ('annex'), ('barn')", 'create table lent(id integer primary key, place text references place(name))', "insert into lent values (1, 'barn')"] });
  assert.equal(record.result.edit.columns[1].foreignKey, true);
  await cell(1, 2).click(); await page.keyboard.type('a'); await page.waitForTimeout(400); await settled();
  const list = page.locator('#cell-choices [role="option"]');
  assert.deepEqual(await list.allTextContents().then(found => found.slice(0, 2).sort()), ['annex', 'attic']);
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await settled();
  await page.locator('#output-submit').click();
  const read = async () => { for (;;) { try { return (await service.query('select place from lent', { sessionId: 'a' })).rows[0][0]; } catch (error) { if (error.code !== 'ROCKETBRAIN_SESSION_BUSY') throw error; await page.waitForTimeout(20); } } };
  for (let round = 0; round < 50 && await read() === 'barn'; round++) await page.waitForTimeout(40);
  for (let round = 0; round < 50 && record.editBusy; round++) await page.waitForTimeout(40);
  await settled();
  assert.ok(['annex', 'attic'].includes(await read()));
  assert.deepEqual(errors, []);
});