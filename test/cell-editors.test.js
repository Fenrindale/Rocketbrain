'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gridOf, runtime } = require('./helpers/grid-page');
const { LiveConsoleService } = require('../src/db/live/console-service');

const options = { skip: runtime.skip, timeout: 60000 };
const source = fs.readFileSync(path.join(__dirname, '../src/ui/results.js'), 'utf8'), part = source.slice(source.indexOf('// BEGIN cell help'), source.indexOf('// END cell help'));
const help = new Function(`${part}\nreturn { listedValues, fittingValues, momentKind, readMoment, writeMoment, monthWeeks };`)();

const before = ['create table entry(id integer primary key, author integer, kind text, born date, at_time time, seen datetime, is_open boolean, one_bit integer, note text)',
  "insert into entry values (1, 3, 'open', '2026-03-04', '13:05:09', '2026-03-04 13:05:09.123', 1, 1, 'first'), (2, null, null, null, null, null, null, null, null), (3, 117, 'draft', '1999-12-31', '00:00:00', '1999-12-31 23:59:59', 0, 0, 'third')"];
const COLUMN = { id: 1, author: 2, kind: 3, born: 4, at_time: 5, seen: 6, is_open: 7, one_bit: 8, note: 9 };

/** The rows of the table, with types that SQLite itself does not know. */
async function entries(t, types = {}) {
  const own = LiveConsoleService.prototype.gridTable;
  LiveConsoleService.prototype.gridTable = async function (...given) {
    const table = await own.apply(this, given);
    for (const column of table?.columns ?? []) Object.assign(column, types[column.name]);
    return table;
  };
  t.after(() => { LiveConsoleService.prototype.gridTable = own; });
  const made = await gridOf(t, 'select * from entry order by id', { before }), { page } = made;
  const cell = (row, name) => made.cell(row, COLUMN[name]);
  return { ...made, cell,
    open: async (row, name) => { await cell(row, name).click(); await page.keyboard.press('F2'); },
    field: () => page.evaluate(() => document.querySelector('#grid .inline-cell-input')?.value),
    list: () => page.evaluate(() => [...document.querySelectorAll('.cell-help [role="option"]')].map(option => (option.getAttribute('aria-selected') === 'true' ? '> ' : '') + option.textContent)),
    focus: () => page.evaluate(() => document.activeElement.getAttribute('aria-label')),
    box: page.locator('.cell-help') };
}

test('the values of a type are read as the engine writes them', () => {
  assert.deepEqual(help.listedValues("enum('draft','it''s','a,b','c\\\\d')"), ['draft', "it's", 'a,b', 'c\\d']);
  assert.deepEqual(help.listedValues("set('red','green')"), ['red', 'green']);
  assert.deepEqual(help.listedValues("ENUM('a\\n', 'b')"), ['a\\n', 'b']);
  assert.deepEqual([help.listedValues('varchar(40)'), help.listedValues(undefined), help.listedValues('settlement')], [undefined, undefined, undefined]);
  assert.deepEqual(help.fittingValues(['open', 'closed', 'draft'], 'D'), ['draft', 'closed']);
  assert.deepEqual(help.fittingValues(['open', 'closed'], ''), ['open', 'closed']);
});

test('a moment is read and written without losing its fraction and its time zone', () => {
  assert.deepEqual(['date', 'time(3)', 'timetz', 'timestamp', 'timestamp with time zone', 'datetime(6)', 'DATE', 'year', 'interval', 'varchar'].map(help.momentKind),
    ['date', 'time', 'time', 'datetime', 'datetime', 'datetime', 'date', undefined, undefined, undefined]);
  for (const [kind, text] of [['date', '2026-03-04'], ['date', '0099-02-28'], ['time', '13:05:09'], ['time', '00:00:00.5+09'], ['datetime', '2026-03-04 13:05:09.123'], ['datetime', '2026-03-04T13:05:09Z'], ['datetime', '2024-02-29 23:59:59.000001+09:30']])
    assert.equal(help.writeMoment(kind, help.readMoment(kind, text)), text);
  for (const [kind, text] of [['date', '0000-00-00'], ['date', '2026-02-29'], ['date', '2026-03-04 '], ['datetime', 'infinity'], ['datetime', '2026-03-04 25:00:00'], ['datetime', '2026-03-04 13:05:09 BC'], ['time', '-12:00:00'], ['time', '130:00:00'], ['time', '2026-03-04 13:05:09'], ['date', '']])
    assert.equal(help.readMoment(kind, text), undefined, text);
});

test('the weeks of a month begin on Sunday and are counted from the one with the first of January', () => {
  const march = help.monthWeeks(2026, 3), december = help.monthWeeks(2026, 12);
  assert.deepEqual(march.map(([week]) => week), [10, 11, 12, 13, 14]);
  assert.deepEqual(march[0][1], [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(march[4][1], [29, 30, 31, undefined, undefined, undefined, undefined]);
  assert.deepEqual(december.map(([week]) => week), [49, 50, 51, 52, 1]);
  assert.deepEqual(december[0][1], [undefined, undefined, 1, 2, 3, 4, 5]);
});

test('Ctrl+Space in a cell of an ENUM column lists its values, Enter puts one into the field and a second Enter keeps it', options, async t => {
  const { page, errors, cell, open, field, list, box } = await entries(t, { kind: { type: "enum('draft','open','closed')" } });
  await open(1, 'kind');
  assert.deepEqual([await field(), await box.count()], ['open', 0]);
  await page.keyboard.press('Control+Space');
  assert.deepEqual(await list(), ['> open']);
  await page.keyboard.press('Escape');
  assert.deepEqual([await box.count(), await field()], [0, 'open']);
  await page.keyboard.press('Escape');
  assert.equal(await field(), undefined);
  // An empty cell has all of them, also those that no row has.
  await open(2, 'kind');
  await page.keyboard.press('Control+Space');
  assert.deepEqual(await list(), ['> draft', 'open', 'closed']);
  assert.deepEqual(await page.evaluate(() => { const own = document.activeElement; return [own.getAttribute('role'), own.getAttribute('aria-expanded'), document.getElementById(own.getAttribute('aria-activedescendant')).textContent]; }), ['combobox', 'true', 'draft']);
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
  assert.deepEqual(await list(), ['draft', '> open', 'closed']);
  await page.keyboard.press('Enter');
  assert.deepEqual([await field(), await box.count(), await cell(2, 'kind').locator('input').count()], ['open', 0, 1]);
  await page.keyboard.press('Enter');
  assert.deepEqual([await field(), await cell(2, 'kind').textContent()], [undefined, 'open']);
  assert.deepEqual(errors, []);
});

test('a letter brings the values that have it, a digit and a word that fits none do not', options, async t => {
  const { page, errors, cell, open, field, list, box, at } = await entries(t, { kind: { type: "enum('draft','open','closed')" } });
  await cell(2, 'kind').click();
  await page.keyboard.type('d');
  await box.waitFor();
  assert.deepEqual(await list(), ['> draft', 'closed']);
  assert.deepEqual(await box.locator('b').allTextContents(), ['d', 'd']);
  await page.keyboard.type('r');
  assert.deepEqual(await list(), ['> draft']);
  await page.keyboard.type('x');
  assert.equal(await box.count(), 0);
  await page.keyboard.press('Backspace');
  // Tab takes the place of the whole text.
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Control+Space');
  assert.deepEqual(await list(), ['> draft', 'closed']);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Tab');
  assert.equal(await field(), 'closed');
  await page.keyboard.press('Escape');
  await cell(2, 'author').click();
  await page.keyboard.type('1');
  await page.waitForTimeout(250);
  assert.deepEqual([await field(), await box.count()], ['1', 0]);
  await page.keyboard.press('Escape');
  // Enter right behind a word keeps the word.
  await cell(2, 'note').click();
  await page.keyboard.type('fir'); await page.keyboard.press('Enter');
  assert.deepEqual([await cell(2, 'note').textContent(), await at()], ['fir', '3:9']);
  // A word that stands there as a whole needs no list.
  await open(1, 'note');
  await page.keyboard.type('third');
  await page.waitForTimeout(250);
  assert.equal(await box.count(), 0);
  assert.deepEqual(errors, []);
});

test('other columns suggest what their rows have, and null where a word cannot be one', options, async t => {
  const { page, errors, cell, open, field, list } = await entries(t);
  await open(2, 'author');
  await page.keyboard.press('Control+Space');
  assert.deepEqual(await list(), ['> null', '3', '117']);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await open(1, 'author');
  await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await page.keyboard.press('Control+Space'); await page.keyboard.press('Enter');
  assert.equal(await field(), 'null');
  await page.keyboard.press('Enter');
  assert.match(await cell(1, 'author').textContent(), /null/iu);
  await open(2, 'note');
  await page.keyboard.press('Control+Space');
  assert.deepEqual(await list(), ['> first', 'third']);
  // A press chooses, two insert.
  await page.locator('.cell-help [role="option"]').nth(1).click();
  assert.deepEqual([await list(), await field()], [['first', '> third'], '']);
  await page.locator('.cell-help [role="option"]').nth(1).dblclick();
  assert.equal(await field(), 'third');
  assert.deepEqual(errors, []);
});

test('F2 on a date opens the calendar, and a day goes into the cell at once', options, async t => {
  const { page, errors, cell, open, field, focus, box, at } = await entries(t);
  const days = () => box.locator('tbody button').allTextContents(), chosen = () => box.locator('[aria-current]').getAttribute('aria-label');
  await open(1, 'born');
  assert.deepEqual([await focus(), await field(), await chosen(), (await days()).length], ['Month', '2026-03-04', 'March 4, 2026', 31]);
  assert.deepEqual(await box.locator('tbody th').allTextContents(), ['10', '11', '12', '13', '14']);
  await box.getByLabel('March 17, 2026').click();
  assert.deepEqual([await box.count(), await field(), await cell(1, 'born').textContent(), await at()], [0, undefined, '2026-03-17', '2:4']);
  // Another month keeps the day where it has one. The first Escape takes everything back, the second closes the editor.
  await open(3, 'born');
  await box.getByLabel('Month').selectOption({ label: 'February' });
  assert.deepEqual([await field(), await chosen(), (await days()).length], ['1999-02-28', 'February 28, 1999', 28]);
  await box.getByLabel('Year').fill('2000');
  assert.deepEqual([await field(), (await days()).length], ['2000-02-28', 29]);
  await page.keyboard.press('Escape');
  assert.deepEqual([await box.count(), await field()], [0, '1999-12-31']);
  await page.keyboard.press('Escape');
  assert.deepEqual([await field(), await cell(3, 'born').textContent()], [undefined, '1999-12-31']);
  // The arrows go through the days and over the ends of the months, and Enter keeps the day.
  await open(3, 'born');
  await box.locator('[aria-current]').focus();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  assert.deepEqual([await chosen(), await focus()], ['January 8, 2000', 'January 8, 2000']);
  await page.keyboard.press('Enter');
  assert.equal(await cell(3, 'born').textContent(), '2000-01-08');
  assert.deepEqual(errors, []);
});

test('today and none stand under the calendar, and a typed date opens none', options, async t => {
  const { page, errors, cell, open, field, box, focus } = await entries(t);
  const today = await page.evaluate(() => { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(number => String(number).padStart(2, '0')).join('-'); });
  await open(2, 'born');
  assert.deepEqual([await field(), await box.locator('[aria-current]').textContent()], ['', String(Number(today.slice(8)))]);
  // Nothing was chosen: Enter leaves the cell alone.
  await page.keyboard.press('Enter');
  assert.match(await cell(2, 'born').textContent(), /null/iu);
  await open(2, 'born');
  await box.getByRole('button', { name: 'today: ' + today }).click();
  assert.equal(await cell(2, 'born').textContent(), today);
  await open(1, 'born');
  await box.getByRole('button', { name: 'none' }).click();
  assert.match(await cell(1, 'born').textContent(), /null/iu);
  await cell(3, 'born').click();
  await page.keyboard.type('2001');
  assert.deepEqual([await field(), await box.count()], ['2001', 0]);
  // The button beside the field opens it, and what the field cannot tell begins today.
  await cell(3, 'born').locator('.inline-cell-more').click();
  assert.deepEqual([await focus(), await field()], ['Month', '2001']);
  await cell(3, 'born').locator('.inline-cell-more').click();
  assert.deepEqual([await box.count(), await field()], [0, '2001']);
  assert.deepEqual(errors, []);
});

test('a column that takes no null has no none', options, async t => {
  const { errors, open, box } = await entries(t, { born: { nullable: false } });
  await open(1, 'born');
  assert.equal(await box.getByRole('button', { name: 'none' }).isDisabled(), true);
  assert.deepEqual(errors, []);
});

test('a time has a clock and a timestamp both, with the fraction kept', options, async t => {
  const { page, errors, cell, open, field, focus, box } = await entries(t);
  await open(1, 'at_time');
  // The field of a time keeps the focus, and what is typed goes into the clock.
  assert.deepEqual([await box.locator('input').count(), await page.evaluate(() => document.activeElement.className)], [3, 'inline-cell-input']);
  await page.keyboard.type('07:08:09');
  assert.deepEqual(await box.locator('input').evaluateAll(inputs => inputs.map(input => input.value)), ['7', '8', '9']);
  await box.getByLabel('Hour').focus(); await page.keyboard.press('ArrowUp');
  assert.equal(await field(), '08:08:09');
  await page.keyboard.press('Enter');
  assert.equal(await cell(1, 'at_time').textContent(), '08:08:09');
  await open(1, 'seen');
  assert.deepEqual([await focus(), await box.locator('select').count(), await box.locator('input').count(), await box.locator('table').count()], ['Day', 2, 4, 0]);
  await box.getByLabel('Day').selectOption('31');
  await box.getByLabel('Month').selectOption({ label: 'April' });
  await box.getByLabel('Second').fill('60');
  assert.equal(await field(), '2026-04-30 13:05:09.123');
  await box.getByLabel('Second').fill('5');
  await page.keyboard.press('Enter');
  assert.equal(await cell(1, 'seen').textContent(), '2026-04-30 13:05:05.123');
  // Tab stays among the parts of the popup.
  await open(3, 'seen');
  const round = [];
  for (let step = 0; step < 6; step++) { await page.keyboard.press('Tab'); round.push(await focus()); }
  assert.deepEqual(round, ['Month', 'Year', 'Hour', 'Minute', 'Second', 'Day']);
  assert.deepEqual(errors, []);
});

test('a press outside keeps what was chosen, and several chosen cells take the day together', options, async t => {
  const { page, errors, cell, open, box, field } = await entries(t);
  await open(1, 'born');
  await box.getByLabel('Month').selectOption({ label: 'May' });
  await cell(1, 'id').click();
  assert.deepEqual([await box.count(), await field(), await cell(1, 'born').textContent()], [0, undefined, '2026-05-04']);
  await cell(1, 'born').click();
  await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('F2');
  await box.locator('tbody button').first().click();
  const texts = [await cell(1, 'born').textContent(), await cell(2, 'born').textContent(), await cell(3, 'born').textContent()];
  assert.equal(new Set(texts).size, 1, texts.join());
  assert.match(texts[0], /^\d{4}-\d\d-01$/u);
  assert.deepEqual(errors, []);
});

test('a column that is on or off opens the choice between true, false and null', options, async t => {
  const { page, errors, cell, open, list, field, box, at } = await entries(t, { one_bit: { type: 'bit(1)', kind: 'binary' } });
  await open(1, 'is_open');
  assert.deepEqual([await list(), await field()], [['> true', 'false', 'null'], undefined]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  assert.deepEqual([await cell(1, 'is_open').textContent(), await box.count(), await at()], ['0', 0, '1:7']);
  await open(3, 'is_open');
  assert.deepEqual(await list(), ['true', '> false', 'null']);
  await page.keyboard.press('Escape');
  assert.deepEqual([await box.count(), await at(), await cell(3, 'is_open').textContent()], [0, '3:7', '0']);
  await cell(2, 'one_bit').dblclick();
  assert.deepEqual(await list(), ['true', 'false', '> null']);
  await page.locator('.cell-help [role="option"]').first().click();
  assert.equal(await cell(2, 'one_bit').textContent(), '0x01');
  assert.deepEqual(errors, []);
});

test('what was chosen goes to the database', options, async t => {
  const { page, errors, open, record, settled, read, box, cell } = await entries(t);
  await open(1, 'born');
  await box.getByLabel('March 17, 2026').click();
  await open(1, 'is_open');
  await page.keyboard.press('f'); await page.keyboard.press('Enter');
  assert.deepEqual([await cell(1, 'born').textContent(), await cell(1, 'is_open').textContent()], ['2026-03-17', '0']);
  await page.keyboard.press('Control+Enter');
  for (let turn = 0; turn < 40 && (!turn || record.editBusy || record.hasDraft); turn++) await settled();
  assert.deepEqual([record.gridError, await read('select born, is_open from entry where id = 1')], [undefined, ['2026-03-17|0']]);
  assert.deepEqual(errors, []);
});
