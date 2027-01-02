'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');

const options = { skip: runtime.skip, timeout: 60000 };
const before = ['create table shelf(id integer primary key, label text)', "insert into shelf values (1,'deep'),(2,'high')", 'create table book(id integer primary key, title text, shelf_id integer)',
  "insert into book values (10,'Ash',1),(11,'Birch',1),(12,'Cedar',2),(13,'Doubt',null)"];
const books = 'select b.id, b.title, s.id as shelf, s.label from book b left join shelf s on s.id = b.shelf_id order by b.id';
const marked = (page, column) => page.locator(`#grid tbody td:nth-child(${column + 1})`).evaluateAll(cells => cells.map(cell => cell.classList.contains('modified')));

test('a changed value stands at once in every row that shows it, and Revert takes it out of all of them', options, async t => {
  const { page, errors, cell, texts, settled, read } = await gridOf(t, books, { before });
  await cell(1, 4).click();
  await page.keyboard.type('low');
  await page.keyboard.press('Enter');
  assert.deepEqual([await texts(4), await marked(page, 4)], [['low', 'low', 'high', '<null>'], [true, true, false, false]]);
  // The second row takes another value, and the first one goes with it.
  await cell(2, 4).click();
  await page.keyboard.type('lower');
  await page.keyboard.press('Enter');
  assert.deepEqual(await texts(4), ['lower', 'lower', 'high', '<null>']);
  await cell(2, 4).click();
  await page.keyboard.press('Control+Alt+z'); await settled();
  assert.deepEqual([await texts(4), await marked(page, 4)], [['deep', 'deep', 'high', '<null>'], [false, false, false, false]]);
  assert.deepEqual([await read('select label from shelf order by id'), errors], [['deep', 'high'], []]);
});

test('Submit shows the statements first and runs them from there', options, async t => {
  const { page, errors, cell, texts, settled, read } = await gridOf(t, books, { before });
  await cell(2, 4).click(); await page.keyboard.type('low'); await page.keyboard.press('Tab');
  await cell(3, 2).click(); await page.keyboard.type('Cherry'); await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter'); await settled();
  assert.equal(await page.locator('#review-panel').isVisible(), true);
  assert.equal((await page.locator('#review-sql').textContent()).trim(), "UPDATE main.shelf\nSET label = 'low'\nWHERE id = 1;\n\nUPDATE main.book\nSET title = 'Cherry'\nWHERE id = 12;");
  assert.deepEqual(await read('select label from shelf order by id'), ['deep', 'high']);
  await page.locator('#apply').click(); await settled();
  assert.equal(await page.locator('#review-panel').isVisible(), false);
  assert.deepEqual([await read('select label from shelf order by id'), await read('select title from book order by id')], [['low', 'high'], ['Ash', 'Birch', 'Cherry', 'Doubt']]);
  assert.deepEqual([await texts(4), await marked(page, 4), errors], [['low', 'low', 'high', '<null>'], [false, false, false, false], []]);
});

test('without the preview Submit runs at once, and a submit after each cell does too', options, async t => {
  const { page, errors, cell, settled, read, vscode, host } = await gridOf(t, books, { before });
  const set = values => { vscode.workspace.getConfiguration = () => ({ get: (name, fallback) => values[name] ?? fallback }); host.send(); return settled(); };
  await set({ 'dataEditor.joinDmlPreview': false });
  await cell(1, 4).click(); await page.keyboard.type('low'); await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter'); await settled();
  assert.deepEqual(await read('select label from shelf order by id'), ['low', 'high']);
  await set({ 'dataEditor.joinDmlPreview': false, 'dataEditor.submitChangesImmediately': true });
  await cell(1, 4).click();
  await page.keyboard.press('Control+Alt+n'); await settled();
  assert.deepEqual([await read('select count(*) from shelf where label is null'), errors], [['1'], []]);
});

test('a cell that cannot be changed says why, and no row is added or deleted', options, async t => {
  const { page, errors, cell, state, settled } = await gridOf(t, books, { before });
  const why = async (row, column) => { await cell(row, column).click(); await page.keyboard.press('F2'); await page.keyboard.type('x'); await settled(); const text = await page.evaluate(() => [...document.body.children].map(item => item.textContent).join('\n')); await page.keyboard.press('Escape'); await settled(); return text; };
  assert.match(await why(4, 4), /This value is read-only\.This row has no row of shelf\./u);
  assert.match(await why(1, 1), /This value is read-only\.id is the key of book, which finds the row of a change\./u);
  assert.equal((await state()).isEditing, false);
  await cell(4, 4).click(); await page.keyboard.type('x');
  assert.equal((await state()).isEditing, false);
  assert.equal(await page.locator('#add-row').isDisabled(), true);
  await cell(1, 2).click(); await page.keyboard.press('Control+y'); await settled();
  assert.equal(await page.locator('#grid tr.deleted').count(), 0);
  assert.deepEqual(errors, []);
});
