'use strict';

// The rows of a query result: numbers are sorted as numbers, a row keeps its number wherever it stands, and what is pasted past the last row is told
// (docs/desktop-04970-grid-watched.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');

const options = { skip: runtime.skip, timeout: 60000 };
const many = (rows, label = "'r' || i") => ['create table many(id integer primary key, label text, side text)',
  `insert into many with recursive c(i) as (select 1 union all select i + 1 from c where i < ${rows}) select i, ${label}, 'side ' || (i % 2) from c`];
const column = (page, at) => page.evaluate(at => [...document.querySelectorAll('#grid tbody tr:not([hidden])')].map(row => row.cells[at].innerText.trim()), at);

test('a column of numbers is sorted by what they are worth, also below zero and with more digits than an ordinary number has', options, async t => {
  const { page, settled, errors, cell } = await gridOf(t, 'select * from num order by id', { before: ['create table num(id integer primary key, amount real, whole integer, label text)',
    `insert into num values (1, 1.5, -5, 'a10'), (2, 1.25, -10, 'a9'), (3, -2.5, 9007199254740993, 'B1'), (4, -10.75, 9007199254740992, 'a1'), (5, 10.05, -9007199254740993, null), (6, 10.5, -9007199254740992, 'b2'), (7, null, null, '')`] });
  const sorted = async (at, key) => { await cell(1, at).click(); await page.keyboard.press(key); await settled(); const found = await column(page, at); await page.keyboard.press('Control+Alt+Shift+Backspace'); await settled(); return found; };
  assert.deepEqual(await sorted(2, 'Alt+Shift+ArrowUp'), ['-10.75', '-2.5', '1.25', '1.5', '10.05', '10.5', '<null>']);
  assert.deepEqual(await sorted(2, 'Alt+Shift+ArrowDown'), ['<null>', '10.5', '10.05', '1.5', '1.25', '-2.5', '-10.75']);
  assert.deepEqual(await sorted(3, 'Alt+Shift+ArrowUp'), ['-9007199254740993', '-9007199254740992', '-10', '-5', '9007199254740992', '9007199254740993', '<null>']);
  assert.deepEqual(await sorted(4, 'Alt+Shift+ArrowUp'), ['', 'a1', 'a9', 'a10', 'B1', 'b2', '<null>'], 'words as before');
  assert.deepEqual(errors, []);
});

test('Documentation of a cell and its link are those of the row on the second page too', options, async t => {
  const { page, settled, host, vscode, errors } = await gridOf(t, 'select * from many order by id', { service: { mostRows: 100000 }, before: many(1200, "'https://example.invalid/' || i") }), opened = [], read = [];
  vscode.env.openExternal = async uri => { opened.push(String(uri)); return true; };
  vscode.Uri.parse = value => value;
  const capture = host.captureCellDocumentation.bind(host);
  host.captureCellDocumentation = (...args) => { const found = capture(...args); read.push(found.value); return found; };
  await page.locator('#page-next').click(); await settled();
  await page.locator('#grid tbody tr td').nth(2).click();
  assert.equal(await page.locator('#grid tbody tr td').first().innerText(), '501');
  await page.keyboard.press('F4'); await settled();
  for (let turn = 0; turn < 20 && !read.length; turn++) { await page.keyboard.press('Control+q'); await settled(); await page.waitForTimeout(150); }
  assert.deepEqual([opened, [...new Set(read)]], [['https://example.invalid/501'], ['https://example.invalid/501']]);
  assert.deepEqual(errors, []);
});

test('in a sorted grid the number beside a row, Jump to Row, the status bar and a reader of the screen mean the same row', options, async t => {
  const { page, settled, errors, vscode, cell } = await gridOf(t, 'select * from many order by id', { before: many(300) }), states = [];
  vscode.commands.executeCommand = async (id, state) => { if (id === 'rocketbrain.desktop.gridStatus' && state) states.push(state); };
  const jump = async number => {
    await page.keyboard.press('Control+g'); await page.locator('#result-row-choice').fill(number); await page.keyboard.press('Enter'); await settled();
    for (let turn = 0; turn < 40 && String(states.at(-1)?.row) !== number; turn++) await page.waitForTimeout(25);
    const [head, heard] = await page.evaluate(() => [document.activeElement.closest('#grid tr')?.cells[0].innerText.trim(), document.activeElement.getAttribute('aria-label')?.split(',')[0]]);
    return [head, heard, states.at(-1)?.row];
  };
  await cell(1, 1).click(); await page.keyboard.press('Alt+Shift+ArrowDown'); await settled(); await cell(1, 1).click();
  assert.equal((await column(page, 1))[0], '300');
  assert.deepEqual(await jump('5'), ['5', 'Row 5', 5]);
  // A row on another page of 100, with every second one left out by the local filter.
  await page.locator('#query-page-size').click(); await page.getByRole('menuitemradio', { name: /^100/u }).first().click(); await settled();
  await page.locator('#grid tbody tr:not([hidden]) td').nth(3).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Local Filter By Cell Value', exact: true }).click(); await settled();
  await page.locator('#grid tbody tr:not([hidden]) td').nth(1).click();
  assert.deepEqual(await jump('40'), ['40', 'Row 40', 40]);
  assert.deepEqual(errors, []);
});

test('lines and columns that are pasted past the last ones are told, and the others go in', options, async t => {
  const { page, cell, settled, errors, host, texts } = await gridOf(t, 'select * from crate order by id');
  const paste = async text => { await page.evaluate(text => { const data = new DataTransfer(); data.setData('text/plain', text); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, text); await settled(); };
  await cell(2, 2).click();
  await paste('a\nb\nc\nd\ne');
  assert.deepEqual([await texts(2), host.activeResult().draftCount], [['pears', 'a', 'b'], 2]);
  assert.match(await page.locator('#grid-error-text').innerText(), /^3 of the 5 pasted lines have no row here/u);
  await cell(1, 2).click();
  await paste('x\ny\nz\nw');
  assert.match(await page.locator('#grid-error-text').innerText(), /^1 of the 4 pasted lines has no row here and was left out/u);
  await cell(3, 2).click();
  await paste('last\t9.5\tmore\tand more\n');
  assert.deepEqual([(await texts(2))[2], (await texts(3))[2]], ['last', '9.5']);
  assert.equal(await page.locator('#grid-error-text').innerText(), '2 of the 4 pasted columns have no column here and were left out.');
  assert.deepEqual(errors, []);
});
