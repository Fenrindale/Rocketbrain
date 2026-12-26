'use strict';

// The field that opens in a cell: of a value that cannot be changed, of a long one and of one with several lines. How much of a value was
// read stands in front of it (docs/desktop-04970-grid-watched.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');

const options = { skip: runtime.skip, timeout: 90000 };
const HINT = ['Result set is read-only.', 'One or more columns are not associated with any table'];
/** The open field, its place in the table and the words around it. */
const fieldOf = page => page.evaluate(() => {
  const field = document.querySelector('#grid .inline-cell-input'), hint = document.querySelector('body > [role="alert"]');
  if (!field) return { hint: hint && [...hint.children].map(line => line.textContent) };
  const cell = field.closest('td'), [box, own, table] = [field, cell, cell.closest('table')].map(node => node.getBoundingClientRect());
  return { tag: field.tagName, value: field.value, at: [field.selectionStart, field.selectionEnd], focused: document.activeElement === field, lines: field.rows, scrolls: field.scrollHeight > field.clientHeight + 1,
    top: field.scrollTop, wide: box.width > own.width + 2, inside: box.right <= table.right + 1, row: Math.round(own.height), hint: hint && [...hint.children].map(line => line.textContent), hintAbove: hint && hint.getBoundingClientRect().bottom <= own.top };
});

test('Enter opens a value that cannot be changed: it can be read and copied, and typing says why it stays', options, async t => {
  const { page, errors, at, texts } = await gridOf(t, "select 1 as one, 'x' as two, null as three union all select 2, 'y', 'z'"), before = [await texts(1), await texts(2), await texts(3)];
  await page.locator('#grid tbody tr:first-child td:nth-child(3)').click();
  // A letter alone does nothing.
  await page.keyboard.press('a');
  assert.equal((await fieldOf(page)).value, undefined);
  for (const [open, column, value] of [['Enter', 3, 'x'], ['F2', 3, 'x'], ['Alt+Enter', 2, '1'], ['Enter', 4, '']]) {
    await page.locator(`#grid tbody tr:first-child td:nth-child(${column})`).click();
    await page.keyboard.press(open);
    let field = await fieldOf(page);
    assert.deepEqual([field.tag, field.value, field.at, field.focused, field.hint], ['INPUT', value, [0, 0], true, null], open);
    await page.keyboard.press('b');
    field = await fieldOf(page);
    assert.deepEqual([field.value, field.at, field.focused, field.hint], [value, [0, 0], true, HINT], open);
    await page.keyboard.press('Escape');
    assert.deepEqual([await fieldOf(page), await at()], [{ hint: null }, `1:${column - 1}`], open);
  }
  await page.locator('#grid tbody tr:first-child td:nth-child(3)').dblclick();
  assert.equal((await fieldOf(page)).value, 'x');
  // Enter goes on below, Tab beside, and pressing another cell closes it as well.
  await page.keyboard.press('Enter');
  assert.deepEqual([(await fieldOf(page)).value, await at()], [undefined, '2:2']);
  await page.keyboard.press('Enter'); await page.keyboard.press('Shift+Tab');
  assert.deepEqual([(await fieldOf(page)).value, await at()], [undefined, '2:1']);
  await page.keyboard.press('Enter');
  await page.locator('#grid tbody tr:first-child td:nth-child(4)').click();
  assert.deepEqual([(await fieldOf(page)).value, await at()], [undefined, '1:3']);
  assert.deepEqual([await texts(1), await texts(2), await texts(3)], before);
  assert.deepEqual(errors, []);
});

test('a field is as wide as its cell, and lies below the heads and the pinned columns when the grid scrolls', options, async t => {
  const { page, errors, cell, settled } = await gridOf(t, 'select * from w order by id', { before: ['create table w(id integer primary key, a text, b text, c text, d text)',
    "insert into w with recursive c(i) as (select 1 union all select i + 1 from c where i < 60) select i, 'a' || i, 'line' || char(10) || 'two', i, '" + 'wide '.repeat(60) + "' from c"] });
  await page.setViewportSize({ width: 420, height: 420 });
  const widths = () => page.evaluate(() => { const field = document.activeElement; return [field.tagName, Math.round(field.getBoundingClientRect().width - field.closest('td').getBoundingClientRect().width)]; });
  const typing = [[1, 'Enter'], [2, 'Enter'], [4, 'Enter'], [4, '7']];
  for (const [column, open] of typing) {
    await cell(2, column).click();
    await page.evaluate(place => { const cells = document.querySelectorAll('#grid tbody tr:nth-child(2) td'); cells[place].style.maxWidth = cells[place].style.width = '60px'; }, column);
    await page.keyboard.press(open);
    assert.deepEqual(await widths(), ['INPUT', 0], `${column} ${open}`);
    await page.keyboard.press('Escape');
  }
  await page.locator('#grid thead th[data-result-column="0"]').click({ button: 'right' });
  await page.locator('#result-header-menu button').filter({ has: page.getByText('Pin Column', { exact: true }) }).first().click();
  await cell(4, 3).click(); await page.keyboard.press('Enter');
  assert.equal((await fieldOf(page)).tag, 'TEXTAREA');
  // What lies where the field meets the heads, and then the pinned column.
  const over = (down, right) => page.evaluate(([down, right]) => {
    const grid = document.querySelector('#grid'), field = document.querySelector('#grid .inline-cell-input'), box = field.getBoundingClientRect(), head = grid.querySelector('thead th').getBoundingClientRect(), id = grid.querySelector('tbody tr:nth-child(4) td:nth-child(2)').getBoundingClientRect();
    grid.scrollTop += box.top - head.top - down; grid.scrollLeft += box.left - id.left - right;
    const now = field.getBoundingClientRect(), at = right ? [id.right - 4, now.top + 6] : [now.left + 6, head.bottom - 4];
    const found = document.elementFromPoint(...at);
    return [now.top < head.bottom && now.left < id.right, found.tagName, found.closest('td')?.cellIndex];
  }, [down, right]);
  assert.deepEqual(await over(4, 0).then(found => found[1]), 'TH');
  await settled();
  assert.deepEqual((await over(60, 10)).slice(1), ['TD', 1]);
  assert.deepEqual(errors, []);
});

test('an input method and a paste change nothing in it either, and a drawing of the grid keeps it open', options, async t => {
  const { page, client, errors, host, settled } = await gridOf(t, "select 'word' as one");
  await page.locator('#grid tbody td:nth-child(2)').click();
  await page.keyboard.press('Enter');
  await client.send('Input.imeSetComposition', { text: '가', selectionStart: 1, selectionEnd: 1 });
  await client.send('Input.insertText', { text: '가' });
  assert.deepEqual([(await fieldOf(page)).value, (await fieldOf(page)).hint], ['word', HINT]);
  await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'other'); document.activeElement.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', dataTransfer: data, cancelable: true, bubbles: true })); });
  assert.equal((await fieldOf(page)).value, 'word');
  host.send();
  await settled();
  const field = await fieldOf(page);
  assert.deepEqual([field.value, field.focused], ['word', true]);
  assert.deepEqual(errors, []);
});

test('a value of several lines and a long one open wrapped, up to twelve lines high, and are written back whole', options, async t => {
  const words = 'word '.repeat(4000), { page, errors, read, cell, settled } = await gridOf(t, 'select * from note order by id', { before: ['create table note(id integer primary key, body text, tail text)', `insert into note values (1, '${words}', 'short'), (2, 'line one' || char(13) || char(10) || 'line two' || char(13) || char(10) || 'line three', 'three lines'), (3, 'plain', 'plain')`] });
  const height = async row => Math.round((await cell(row, 1).boundingBox()).height), plain = await height(3);
  for (const open of ['Enter', 'Alt+Enter']) {
    await cell(1, 2).click();
    await page.keyboard.press(open);
    let field = await fieldOf(page);
    assert.deepEqual([field.tag, field.value.length, field.at, field.focused, field.lines, field.scrolls, field.top, field.wide, field.inside], ['TEXTAREA', words.length, [0, 0], true, 12, true, 0, true, true], open);
    assert.ok(field.row > 6 * plain, `the row grows with it: ${field.row}`);
    await page.keyboard.press('Escape');
    assert.equal(await height(1), plain);
    await cell(2, 2).click();
    await page.keyboard.press(open);
    field = await fieldOf(page);
    assert.deepEqual([field.value, field.at, field.lines, field.scrolls], ['line one\nline two\nline three', [0, 0], 3, false], open);
    await page.keyboard.press('Escape');
  }
  // The arrows go through its lines, and the breaks stay as they were.
  await cell(2, 2).click();
  await page.keyboard.press('Enter'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End'); await page.keyboard.type('!');
  assert.equal((await fieldOf(page)).value, 'line one\nline two\nline three!');
  await page.keyboard.press('Shift+Enter'); await page.keyboard.type('four');
  assert.equal((await fieldOf(page)).lines, 4);
  await page.keyboard.press('Enter');
  assert.equal((await fieldOf(page)).tag, undefined);
  assert.equal(await cell(2, 2).textContent(), 'line one⏎line two⏎line three!⏎four');
  await page.keyboard.press('Control+Enter');
  await page.waitForFunction(() => !document.querySelector('#grid td.modified'));
  await settled();
  assert.deepEqual(await read('select replace(replace(body, char(13), \'R\'), char(10), \'N\') from note where id = 2'), ['line oneRNline twoRNline three!RNfour']);
  assert.deepEqual(errors, []);
});

test('Shift+Enter shows the value in the panel beside the grid with all of its text selected', options, async t => {
  const { page, errors, cell } = await gridOf(t, 'select * from note order by id', { before: ['create table note(id integer primary key, body text)', "insert into note values (1, printf('%.*c', 300000, 'a')), (2, 'one' || char(10) || 'two')"] });
  const panel = () => page.evaluate(() => { const field = document.activeElement; return [document.querySelector('#side-panel-head [aria-selected="true"]')?.textContent, field.id, field.value?.length, field.selectionStart, field.selectionEnd]; });
  for (const keys of ['Shift+Enter', 'Alt+Shift+Enter']) for (const [row, length] of [[1, 204800], [2, 7]]) {
    await cell(row, 2).click();
    await page.keyboard.press(keys);
    assert.deepEqual(await panel(), ['Value', 'side-panel-value', length, 0, length], keys);
  }
  assert.deepEqual(errors, []);
});

test('in front of a value that is cut stands how much of it was read, and Enter opens that part to be read', options, async t => {
  const { page, errors, cell, record } = await gridOf(t, 'select * from note order by id', { before: ['create table note(id integer primary key, body text, raw blob)', "insert into note values (1, printf('%.*c', 1500000, 'a'), zeroblob(204800)), (2, printf('%.*c', 204800, 'b'), zeroblob(2048000))"] });
  const labels = () => page.locator('#grid td .cut-size').evaluateAll(all => all.map(label => [label.closest('tr').sectionRowIndex, label.closest('td').cellIndex, label.textContent, label === label.parentElement.firstChild]));
  assert.deepEqual(await labels(), [[0, 2, '204.8kB of 1.5MB', true], [1, 3, '204.8kB of 2.05MB', true]]);
  assert.deepEqual([record.result.cut, record.result.cutSizes], [[[0, 1], [1, 2]], [1500000, 2048000]]);
  await cell(1, 2).click();
  await page.keyboard.press('Enter');
  const field = await fieldOf(page);
  assert.deepEqual([field.value.length, field.lines, field.at], [204800, 12, [0, 0]]);
  await page.keyboard.press('x');
  assert.deepEqual([(await fieldOf(page)).value.length, (await fieldOf(page)).hint], [204800, ['Only the beginning of body was read, so it cannot be changed here.']]);
  await page.keyboard.press('Escape');
  assert.equal((await labels()).length, 2, 'the label is there again');
  assert.deepEqual(errors, []);
});

test('one gray line ends the pinned columns, with the keyboard in the grid and without', options, async t => {
  const { page, errors, cell } = await gridOf(t, 'select id, label, weight from crate order by id');
  await page.locator('#grid thead th[data-result-column="1"]').click({ button: 'right' });
  await page.locator('#result-header-menu button').filter({ has: page.getByText('Pin Column', { exact: true }) }).first().click();
  const line = () => page.locator('#grid .result-pinned-end').evaluateAll(cells => [cells.length, ...new Set(cells.map(node => getComputedStyle(node).boxShadow))]);
  await page.evaluate(() => { for (const [name, color] of [['foreground', '#ddd'], ['editor-background', '#111'], ['focusBorder', '#00f']]) document.documentElement.style.setProperty('--vscode-' + name, color); });
  await cell(1, 1).click();
  const focused = await line();
  await page.locator('#output-options').focus();
  assert.deepEqual([focused.length, focused[0], await line()], [2, 4, focused]);
  assert.match(focused[1], /-1px 0px 0px 0px inset$/u);
  assert.deepEqual(errors, []);
});

test('beside a field of several lines the other cells of the row are read as before', options, async t => {
  const { page, errors, cell, settled } = await gridOf(t, 'select * from lines order by id', { before: ['create table lines(id integer primary key, note text, more text)',
    `insert into lines values (1, 'one', 'x'), (2, 'first' || char(10) || 'second' || char(10) || 'third', '한글'), (3, 'three', 'z')`] });
  /** The heights of the rows, and whether the text of the last column stands inside its cell. */
  const look = () => page.evaluate(() => [...document.querySelectorAll('#grid tbody tr')].map(row => {
    const range = document.createRange(), box = row.cells[3].getBoundingClientRect();
    range.selectNodeContents(row.cells[3]);
    const text = range.getBoundingClientRect(), { height } = row.getBoundingClientRect();
    return [height, text.top >= box.top && text.bottom <= box.bottom];
  }));
  const before = await look();
  assert.deepEqual([new Set(before.map(([height]) => height)).size, before.map(([, isInside]) => isInside)], [1, [true, true, true]]);
  await cell(2, 2).click();
  await page.keyboard.press('Enter');
  const open = await look();
  assert.deepEqual([open[1][0] > before[1][0] * 1.8, open.map(([, isInside]) => isInside), open[0][0]], [true, [true, true, true], before[0][0]]);
  await page.keyboard.press('Escape');
  await settled();
  assert.deepEqual(await look(), before);
  assert.deepEqual(errors, []);
});
