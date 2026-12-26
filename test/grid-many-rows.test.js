'use strict';

// A result with more cells than a page can draw: only the rows around the seen place are there, and everything else goes on as with a small one
// (docs/desktop-04970-grid-watched.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');
const { ResultsView } = require('../src/results');

const options = { skip: runtime.skip, timeout: 90000 }, ROWS = 25000;
const FILL = ['create table many(id integer primary key, label text, amount real, city text)',
  `insert into many with recursive c(i) as (select 1 union all select i + 1 from c where i < ${ROWS}) select i, 'row ' || i, i * 0.5, 'city ' || (i % 50) from c`];

async function manyOf(t, sql = 'select * from many order by id', more = {}) {
  const made = await gridOf(t, sql, { before: FILL, maxRows: ROWS, service: { mostRows: 100000, ...more.service }, ...more.options }), { page, settled } = made;
  /** The first and the last row that is seen, how many rows stand in the page, and the cell with the keyboard. */
  const seen = () => page.evaluate(() => {
    const grid = document.querySelector('#grid'), box = grid.getBoundingClientRect(), head = grid.querySelector('thead th').getBoundingClientRect().bottom;
    const rows = [...grid.querySelectorAll('tbody > tr[data-result-row-index]')], shown = rows.filter(row => { const { top, bottom } = row.getBoundingClientRect(); return bottom > head + 1 && top < box.top + grid.clientHeight - 1; });
    const cell = document.activeElement.closest('#grid td'), number = row => row && Number(row.cells[0].textContent.replace(/\D/gu, ''));
    return { from: number(shown[0]), to: number(shown.at(-1)), drawn: rows.length, at: cell && `${number(cell.parentElement)}:${cell.cellIndex}` };
  });
  const keys = async (...names) => { for (const name of names) await page.keyboard.press(name); await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done)))); };
  const row = number => page.locator(`#grid tbody > tr[data-result-row-index="${number - 1}"]`), at = (number, column) => row(number).locator('td').nth(column);
  const scroll = async part => { await page.evaluate(share => { const grid = document.querySelector('#grid'); grid.scrollTop = (grid.scrollHeight - grid.clientHeight) * share; }, part); await keys(); };
  await settled();
  await page.locator('#query-page-size').click();
  await page.getByRole('menuitemradio', { name: 'All', exact: true }).click();
  await settled();
  return { ...made, seen, keys, row, at, scroll };
}

test('only the rows around the seen place stand in the page, and keys and scrolling go through all of them', options, async t => {
  const { page, errors, seen, keys, at, scroll, record } = await manyOf(t);
  assert.equal(record.result.rows.length, ROWS);
  const start = await seen();
  assert.deepEqual([start.from, start.drawn < 100], [1, true]);
  const height = await page.evaluate(() => [document.querySelector('#grid table').getBoundingClientRect().height, document.querySelector('#grid thead').getBoundingClientRect().height, document.querySelector('#grid tbody tr[data-result-row-index]').getBoundingClientRect().height]);
  assert.ok(Math.abs(height[0] - height[1] - ROWS * height[2]) < 2, `the bar at the side counts every row: ${height}`);
  await at(2, 2).click();
  await keys('Control+End');
  const last = await seen();
  assert.deepEqual([last.at, last.to, last.drawn < 200], ['25000:2', ROWS, true]);
  await keys('Home', 'ArrowUp', 'ArrowUp');
  assert.equal((await seen()).at, '24998:1');
  await keys('Control+Home');
  assert.deepEqual([(await seen()).at, (await seen()).from], ['1:1', 1]);
  // A row that is scrolled out of sight keeps the keyboard, and the next arrow shows it again.
  await keys('ArrowDown', 'ArrowDown');
  await scroll(0.5);
  const middle = await seen();
  assert.ok(middle.from > 12000 && middle.to < 13000 && middle.drawn < 100, JSON.stringify(middle));
  assert.equal(middle.at, '3:1');
  await keys('ArrowDown');
  const back = await seen();
  assert.deepEqual([back.at, back.from <= 4 && back.to >= 4], ['4:1', true]);
  await keys('PageDown');
  const down = await seen(), step = Number(down.at.split(':')[0]) - 4;
  assert.ok(step > 5 && step < 40, down.at);
  await keys('PageUp');
  assert.equal((await seen()).at, '4:1');
  for (const share of [1, 0.25, 0.75, 0]) { await scroll(share); const { from, to } = await seen(); assert.ok(to - from > 8, `${share}: ${from} to ${to}`); }
  assert.equal((await seen()).from, 1);
  assert.deepEqual(errors, []);
});

test('a selection reaches over rows that are not drawn: it is painted, counted, added up and copied', options, async t => {
  const { page, errors, keys, at, row, scroll, vscode, host, settled, seen } = await manyOf(t), copied = [], states = [];
  vscode.env.clipboard.writeText = async text => { copied.push(text); };
  vscode.commands.executeCommand = async (id, state) => { if (id === 'rocketbrain.desktop.gridStatus' && state) states.push(state); };
  const painted = () => page.locator('#grid td.result-cell-range-selected').count(), copy = async () => { copied.length = 0; await keys('Control+c'); await settled(); return copied[0]?.split('\n') ?? []; };
  const statusOf = async size => { for (let turn = 0; turn < 40 && (states.at(-1)?.cells !== size || states.at(-1).value === '…'); turn++) await page.waitForTimeout(50); const { row: from, column, cells, rows, value } = states.at(-1); return { from, column, cells, rows, value }; };
  await at(3, 3).click();
  await keys('Control+Shift+End', 'Shift+End');
  assert.deepEqual(await statusOf(2 * (ROWS - 2)), { from: 3, column: 3, cells: 2 * (ROWS - 2), rows: ROWS - 2, value: String((ROWS * (ROWS + 1) / 2 - 3) / 2) });
  await scroll(0.4);
  const { from } = await seen();
  assert.deepEqual([await row(from + 2).locator('td.result-cell-range-selected').count(), await painted() < 1000], [2, true]);
  let lines = await copy();
  assert.deepEqual([lines.length, lines[0], lines.at(-1)], [ROWS - 2, '1.5,city 3', '12500.0,city 0']);
  // Everything, more than the page counts at once.
  await keys('Control+a');
  assert.deepEqual(await statusOf(4 * ROWS), { from: 1, column: 1, cells: 4 * ROWS, rows: ROWS, value: String(ROWS * (ROWS + 1) / 2 * 1.5) });
  lines = await copy();
  assert.deepEqual([lines.length, lines.at(-1)], [ROWS, '25000,row 25000,12500.0,city 0']);
  // A press on the head takes the column, one on a number the row, and with Ctrl another one far away joins it.
  await scroll(0);
  await page.locator('#grid thead th').nth(2).click();
  assert.deepEqual([(await copy()).length, copied[0].slice(0, 11)], [ROWS, 'row 1\nrow 2']);
  await row(2).locator('td').first().click();
  await scroll(1);
  await row(ROWS - 1).locator('td').first().click({ modifiers: ['Control'] });
  assert.deepEqual(await copy(), ['2,row 2,1.0,city 2', '24999,row 24999,12499.5,city 49']);
  assert.equal(host.activeResult().result.rows.length, ROWS);
  assert.deepEqual(errors, []);
});

test('with a changed cell a selection of everything is added up too, once, and a new value counts', options, async t => {
  const { page, errors, keys, at, vscode, settled } = await manyOf(t), states = [], whole = ROWS * (ROWS + 1) / 2 * 1.5;
  vscode.commands.executeCommand = async (id, state) => { if (id === 'rocketbrain.desktop.gridStatus' && state) states.push(state); };
  const sum = async () => { for (let turn = 0; turn < 100 && (states.at(-1)?.cells !== 4 * ROWS || states.at(-1).value === '…'); turn++) await page.waitForTimeout(50); return states.at(-1).value; };
  await at(1, 2).click(); await page.keyboard.type('x'); await keys('Enter'); await settled();
  await keys('Control+a');
  assert.equal(await sum(), String(whole));
  states.length = 0; await page.waitForTimeout(500);
  assert.equal(states.length, 0, 'the page counts no more');
  // The same tab at the side, before and after a value is typed there.
  await keys('Escape'); await at(1, 3).click(); await keys('Shift+Enter'); await settled();
  await at(1, 3).click(); await keys('Control+a');
  assert.equal(await sum(), String(whole));
  await page.locator('#side-panel-value').click(); await page.keyboard.press('Control+a'); await page.keyboard.type('1000.5'); await settled();
  await page.locator('#side-tab-aggregates').click();
  await page.waitForFunction(text => [...document.querySelectorAll('#side-panel-aggregates tr')].some(row => row.textContent === text), 'SUM' + (whole + 1000), { timeout: 10000 });
  assert.deepEqual(errors, []);
});

test('Find, Jump to Row and the local filter know the rows that are not drawn', options, async t => {
  const { page, errors, keys, at, seen, scroll } = await manyOf(t);
  await at(1, 1).click();
  await keys('Control+f');
  await page.locator('#result-find-input').fill('row 2499');
  // 2499, 24990 to 24999.
  await page.waitForFunction(() => /1\s*(?:\/|of)\s*11/u.test(document.querySelector('#result-find').textContent));
  await keys('Shift+Enter');
  const found = await seen();
  assert.ok(found.to >= 24999, JSON.stringify(found));
  assert.equal(await page.locator('#grid td.result-find-match').textContent(), 'row 24999');
  // The mark is still there after its row has been out of sight.
  await scroll(0.2); await scroll(1);
  assert.equal(await page.locator('#grid td.result-find-match').textContent(), 'row 24999');
  await keys('Escape');
  assert.equal((await seen()).at, '24999:2');
  await keys('Control+g');
  await page.locator('#result-row-choice').fill('12000:3');
  await keys('Enter');
  const jumped = await seen();
  assert.deepEqual([jumped.at, jumped.from <= 12000 && jumped.to >= 12000, jumped.drawn < 200], ['12000:3', true, true]);
  // The popup of the local filter lists so many values and says how many more there are; the search finds those too.
  const icon = place => page.locator('#grid .result-local-filter-icon').nth(place), popup = page.locator('#result-local-filter-popup'), table = () => page.evaluate(() => { const [body] = document.querySelector('#grid table').tBodies; return Math.round(body.getBoundingClientRect().height / body.querySelector('tr[data-result-row-index]').getBoundingClientRect().height); });
  await icon(1).click();
  assert.deepEqual([await popup.locator('label input[type=checkbox]').count() <= 1002, await popup.locator('.result-local-filter-rest').textContent()], [true, '24,000 more values. Type a part of one to find it.']);
  await popup.locator('#result-local-filter-search').fill('row 2499');
  await popup.locator('#result-local-filter-select-all').check();
  assert.equal(await table(), 11);
  assert.deepEqual([await page.locator('#grid table').getAttribute('aria-rowcount'), await page.locator('#grid tbody tr[data-result-row-index]').last().getAttribute('aria-rowindex')], ['12', '12']);
  assert.deepEqual(await page.locator('#grid tbody tr[data-result-row-index] td:nth-child(3)').allTextContents(), ['row 2499', ...Array.from({ length: 10 }, (_, at) => `row ${24990 + at}`)]);
  await popup.locator('#result-local-filter-select-all').uncheck();
  assert.equal(await table(), ROWS);
  assert.deepEqual(errors, []);
});

test('rows with letters of other fonts are as high as the others, and scrolling goes on evenly', options, async t => {
  const label = "case id % 3 when 0 then 'two' || char(10) || 'lines' when 1 then '한글 값 ' || id else 'row' end";
  const { page, errors, seen, scroll, keys } = await manyOf(t, `select id, ${label} as label, city from many order by id`);
  assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('#grid tbody tr[data-result-row-index]')].map(row => row.getBoundingClientRect().height)).size), 1);
  await scroll(0.5);
  let { from } = await seen();
  assert.ok(Math.abs(from - ROWS / 2) < 30, String(from));
  const steps = new Set(), one = await page.evaluate(() => document.querySelector('#grid tbody tr[data-result-row-index]').getBoundingClientRect().height);
  for (let turn = 0; turn < 12; turn++) {
    await page.evaluate(step => { document.querySelector('#grid').scrollTop += step; }, one * 10); await keys();
    const next = (await seen()).from;
    steps.add(Math.abs(next - from - 10) <= 1); from = next;
  }
  assert.deepEqual([[...steps], errors], [[true], []]);
});

test('what is typed into many selected cells shows in the rows that come into sight too', options, async t => {
  const { page, errors, seen, keys, at, scroll } = await manyOf(t);
  const label = async () => at((await seen()).from + 1, 2).textContent();
  await at(1, 2).click();
  await keys('Control+Shift+ArrowDown');
  await page.keyboard.type('new');
  await scroll(0.7);
  assert.equal(await label(), 'new');
  await keys('Escape');
  await scroll(0.4);
  assert.match(await label(), /^row \d+$/u);
  assert.deepEqual(errors, []);
});

test('the rows go to the page once, and a page that does not have them asks for them', options, async t => {
  const { page, errors, host, record, settled, seen, at } = await manyOf(t), posted = [], view = host.panelView.webview, post = view.postMessage;
  view.postMessage = data => { posted.push(data); return post(data); };
  const last = () => posted.at(-1).history.find(({ id }) => id === record.id).result;
  await at(2, 2).click();
  host.send(); await settled();
  assert.deepEqual([last().rows, last().edit.rowIds, last().sameRows > 0], [undefined, undefined, true]);
  assert.deepEqual([(await seen()).at, await at(2, 2).textContent(), record.result.rows.length], ['2:2', 'row 2', ROWS]);
  posted.length = 0;
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'results', history: [{ id: 99, result: { columns: ['a'], sameRows: 3 } }] } })));
  await settled();
  assert.deepEqual([posted.length, last().rows.length, last().edit.rowIds.length], [1, ROWS, ROWS]);
  // Another page of the query is other rows.
  posted.length = 0;
  await host.fetchResultPage(record, 1000, 9000); await settled();
  assert.deepEqual([posted.flatMap(({ history = [] }) => history).filter(({ result }) => result?.rows).map(({ result }) => result.rows.length), (await seen()).from], [[9000], 1001]);
  // A message can get lost on its way. The rows after it are as many, but the page has the old ones, and says so.
  view.postMessage = data => { posted.push(data); return Promise.resolve(false); };
  await host.fetchResultPage(record, 10000, 9000); await settled();
  view.postMessage = data => { posted.push(data); return post(data); };
  host.send(); await settled(); await settled();
  assert.deepEqual([(await seen()).from, await page.locator('#grid tbody tr[data-result-row-index] td:nth-child(3)').first().textContent()], [10001, 'row 10001']);
  assert.deepEqual(errors, []);
});

test('a page that shows one result does not get the many rows of the others', () => {
  const host = new ResultsView({ workspace: { isTrusted: true } }, { subscriptions: [] }), posted = [], webview = { postMessage: data => { posted.push(data); return Promise.resolve(true); } };
  const result = (count, id) => ({ id, result: { columns: ['a'], rows: Array.from({ length: count }, (_, at) => [String(at)]), edit: { rowIds: Array.from({ length: count }, (_, at) => `${id}-${at}`) } } }), history = [result(30000, 1), result(30000, 2), result(3, 3)];
  const post = visibleResultIds => { host.postHistory(webview, { type: 'results', history, visibleResultIds }); return posted.at(-1).history.map(({ result }) => [result.rows?.length, result.edit.rowIds?.length]); };
  assert.deepEqual(post([1]), [[30000, 30000], [0, 30000], [3, 3]]);
  assert.deepEqual(post([1]), [[undefined, undefined], [0, 30000], [3, 3]]);
  // It comes to the tab of the other one, and back.
  assert.deepEqual(post([2]), [[0, 30000], [30000, 30000], [3, 3]]);
  assert.deepEqual(post(undefined), [[30000, 30000], [undefined, undefined], [3, 3]]);
  assert.deepEqual(history.map(({ result }) => result.rows.length), [30000, 30000, 3]);
});

test('a reading that large values end goes on behind its last row, and the page says that there is more', options, async t => {
  const { page, record, settled, seen, errors } = await manyOf(t, undefined, { service: { mostBytes: 1024 * 1024 } }), read = record.result.rows.length, words = number => number.toLocaleString('en-US');
  assert.ok(read > 5000 && read < 20000 && record.result.truncated, String(read));
  assert.deepEqual([await page.locator('#query-page-size').textContent(), await page.locator('#query-row-total').textContent()], [`1-${words(read)} ▾`, `of ${words(read + 1)}+`]);
  await page.locator('#page-next').click(); await settled();
  assert.deepEqual([record.result.startRow, Number(record.result.rows[0][0]), (await seen()).from], [read + 1, read + 1, read + 1]);
  assert.deepEqual(errors, []);
});

test('Transpose, Tree and Text show the first rows and say how many there are', options, async t => {
  const { page, errors } = await manyOf(t), view = async name => { await page.locator('#output-view-as').click(); await page.locator('#result-toolbar-menu button').filter({ has: page.getByText(name, { exact: true }) }).first().click(); };
  const note = () => page.locator('#grid [role="note"]').textContent();
  await view('Transpose');
  assert.equal(await note(), 'Only the first 1,000 of 25,000 rows are shown here. The table shows all of them.');
  assert.equal(await page.locator('#grid tbody tr').first().locator('td').count(), 1000);
  await view('Tree');
  assert.equal(await page.locator('#grid [role="note"]').count(), 0, 'all of them fit there');
  assert.equal(await page.locator('#grid details').count(), ROWS);
  await view('Text');
  assert.equal((await page.locator('#grid pre').textContent()).split('\n').length, ROWS + 1);
  await view('Table');
  assert.ok(await page.locator('#grid tbody tr[data-result-row-index]').count() < 100);
  assert.deepEqual(errors, []);
});

test('a cell and a row far down are changed, added and submitted as in a small table', options, async t => {
  const { page, errors, keys, at, seen, read, settled, row, record } = await manyOf(t);
  await at(1, 2).click();
  await keys('Control+ArrowDown', 'Enter');
  await page.keyboard.type('last');
  await keys('Enter');
  assert.equal(await at(ROWS, 2).textContent(), 'last');
  await keys('Control+Home', 'Alt+Insert');
  assert.deepEqual([await page.locator('#grid tbody tr.inserted').count(), (await seen()).to >= ROWS], [1, true]);
  await keys('ArrowRight');
  await page.keyboard.type('new');
  await keys('Enter');
  await keys('Control+Home');
  await row(3).locator('td').first().click();
  await keys('Control+y');
  assert.equal(await page.locator('#grid tbody tr.deleted').count(), 1);
  await keys('Control+Enter'); await settled();
  await page.waitForFunction(() => !document.querySelector('#grid tr.deleted, #grid tr.inserted, #grid td.modified'));
  await settled();
  assert.deepEqual(await read(`select count(*), sum(label = 'last'), sum(id = 3), max(id) from many`), [`${ROWS}|1|0|${ROWS + 1}`]);
  // The rows that are read again are as many as before.
  assert.deepEqual([record.result.rows.length, record.result.truncated, await page.locator('#query-page-size').textContent()], [ROWS, false, '25,000 rows ▾']);
  assert.deepEqual(errors, []);
});
