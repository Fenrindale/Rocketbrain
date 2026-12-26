'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');
const { tablePage } = require('./helpers/live-table');

const options = { skip: runtime.skip, timeout: 60000 };
const crates = 'select * from crate order by id';
const wide = ['create table wide(id integer primary key, ' + Array.from({ length: 14 }, (_, at) => `c${at} text`).join(', ') + ')',
  `insert into wide with recursive n(i) as (select 1 union all select i + 1 from n where i < 60) select i, ${Array.from({ length: 14 }, (_, at) => `'v' || i || '-${at}'`).join(', ')} from n`];

/** The chosen cells and the one with the lead, as row:column. */
const chosen = page => page.evaluate(() => [...document.querySelectorAll('#grid td.result-cell-selected, #grid td.result-cell-range-selected')].map(cell => `${cell.parentElement.sectionRowIndex + 1}:${cell.cellIndex}`).join(' '));

test('Ctrl with an arrow goes to the end of the rows and columns, and with Shift chooses the cells between', options, async t => {
  const { page, errors, cell, at } = await gridOf(t, crates);
  await cell(2, 2).click();
  const steps = [['Control+ArrowDown', '3:2'], ['Control+ArrowDown', '3:2'], ['Control+ArrowUp', '1:2'], ['Control+ArrowRight', '1:3'], ['Control+ArrowLeft', '1:1'], ['ArrowDown', '2:1']];
  for (const [key, place] of steps) { await page.keyboard.press(key); assert.deepEqual([await at(), await chosen(page)], [place, place], key); }
  await page.keyboard.press('Control+Shift+ArrowDown');
  assert.deepEqual([await at(), await chosen(page)], ['3:1', '2:1 3:1']);
  // The other end takes the place of the first one; the cell where it began stays.
  await page.keyboard.press('Control+Shift+ArrowUp');
  assert.deepEqual([await at(), await chosen(page)], ['1:1', '1:1 2:1']);
  await page.keyboard.press('Control+Shift+ArrowRight');
  assert.equal(await chosen(page), '1:1 1:2 1:3 2:1 2:2 2:3');
  assert.deepEqual(errors, []);
});

test('Alt+Enter edits the cell as Enter and F2 do, and Alt+Shift+Enter opens its value as Shift+Enter does', options, async t => {
  const { page, errors, cell, state, settled } = await gridOf(t, crates), panel = page.locator('#result-side-panel');
  for (const key of ['Enter', 'F2', 'Alt+Enter']) {
    await cell(1, 2).click();
    await page.keyboard.press(key);
    assert.deepEqual(await state(), { place: '1:2', editor: 'pears', isEditing: true, field: 'inline-cell-input' }, key);
    assert.equal(await page.evaluate(() => document.activeElement.selectionEnd - document.activeElement.selectionStart), 5, key);
    await page.keyboard.press('Escape');
  }
  for (const key of ['Shift+Enter', 'Alt+Shift+Enter']) {
    await page.keyboard.press(key);
    await settled();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'side-panel-value', key);
    assert.equal(await page.locator('#side-panel-value').inputValue(), 'pears');
    // Escape goes back to the grid and leaves the panel open.
    await page.keyboard.press('Escape');
    assert.deepEqual([(await state()).place, await panel.isVisible()], ['1:2', true], key);
  }
  assert.deepEqual(errors, []);
});

test('Ctrl+Alt+Shift+F puts the caret into WHERE of a table, and Escape there goes back to the cell', options, async t => {
  const { page, errors, settled } = await tablePage(t), focus = () => page.evaluate(() => document.activeElement.id || document.activeElement.closest('td')?.textContent);
  await page.locator('#grid tbody tr:nth-child(3) td:nth-child(3)').click();
  await page.keyboard.press('Control+Alt+Shift+F');
  assert.equal(await focus(), 'table-where');
  await page.keyboard.type('n');
  await settled();
  // The first Escape closes the list of names that opens while a word is typed.
  if (await page.locator('#table-where-choices').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.deepEqual([await focus(), await page.inputValue('#table-where')], ['row 3', 'n']);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focus(), 'row 4');
  assert.deepEqual(errors, []);
});

test('Ctrl+Alt+Shift+F does nothing in the result of a query', options, async t => {
  const { page, errors, cell, state, host } = await gridOf(t, crates), before = host.history.length;
  await page.evaluate(() => { window.heard = 0; window.addEventListener('keydown', event => { if (event.key.toLowerCase() === 'f') window.heard++; }); });
  await cell(1, 2).click();
  await page.keyboard.press('Control+Alt+Shift+F');
  // The window does not hear the key either: it would search in the data source.
  assert.deepEqual([(await state()).place, host.history.length, await page.evaluate(() => window.heard)], ['1:2', before, 0]);
  assert.deepEqual(errors, []);
});

test('Ctrl+C copies the chosen cells, not the empty field in one of them', options, async t => {
  const { page, errors, cell, vscode, settled } = await gridOf(t, 'select * from crate order by id'), copied = [];
  vscode.env.clipboard.writeText = async text => { copied.push(text); };
  await cell(1, 2).click();
  assert.equal(await page.evaluate(() => document.activeElement.className), 'cell-typing-field');
  await page.keyboard.press('Control+c'); await settled();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Control+c'); await settled();
  assert.deepEqual(copied, ['pears', 'pears\nplums']);
  assert.deepEqual(errors, []);
});

test('Ctrl+Alt+Shift+F goes to WHERE from every way of showing the rows of a table', options, async t => {
  const { page, errors, settled } = await tablePage(t), focus = () => page.evaluate(() => document.activeElement.id);
  await page.evaluate(() => { window.heard = 0; window.addEventListener('keydown', event => { if (event.key.toLowerCase() === 'f') window.heard++; }); });
  for (const name of ['Transpose', 'Transpose', 'Tree', 'Text', 'Table']) {
    await page.locator('#output-view-as').click();
    await page.locator('#result-toolbar-menu button').filter({ has: page.getByText(name, { exact: true }) }).first().click(); await settled();
    await page.locator('#result-content').focus();
    await page.keyboard.press('Control+Alt+Shift+F');
    assert.deepEqual([await focus(), await page.evaluate(() => window.heard)], ['table-where', 0], name);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#result-content'))), true, `Escape goes back to the rows shown as ${name}`);
  }
  // The field of Find is none of the rows: the key goes on to the window.
  await page.locator('#grid tbody tr:nth-child(1) td:nth-child(2)').click();
  await page.keyboard.press('Control+f'); await page.evaluate(() => { window.heard = 0; });
  await page.keyboard.press('Control+Alt+Shift+F');
  assert.deepEqual([await focus(), await page.evaluate(() => window.heard)], ['result-find-input', 1]);
  assert.deepEqual(errors, []);
});

test('every key of the grid works while the chosen cell waits for a letter', options, async t => {
  const { page, errors, cell, state, at, settled } = await gridOf(t, 'select * from wide', { before: wide }), press = async key => { await page.keyboard.press(key); return at(); };
  const field = async () => (await state()).field;
  await cell(1, 2).click();
  for (const [key, place] of [['ArrowDown', '2:2'], ['ArrowRight', '2:3'], ['ArrowLeft', '2:2'], ['ArrowUp', '1:2'], ['Tab', '1:3'], ['Shift+Tab', '1:2'], ['End', '1:15'], ['Home', '1:1'], ['Control+End', '60:1'], ['Control+Home', '1:1']]) {
    assert.deepEqual([await press(key), await field()], [place, 'cell-typing-field'], key);
  }
  const down = Number((await press('PageDown')).split(':')[0]);
  assert.ok(down > 3 && down < 30, 'a page of rows, not ' + down);
  assert.equal(await press('PageUp'), '1:1');
  await press('Shift+ArrowDown'); await press('Shift+ArrowRight');
  assert.equal(await chosen(page), '1:1 1:2 2:1 2:2');
  await press('Control+a');
  assert.equal(await page.locator('#grid td.result-cell-range-selected').count(), 60 * 15);
  await cell(1, 2).click();
  await press('Shift+Space');
  assert.equal(await page.locator('#grid td.result-cell-range-selected').count(), 15);
  await cell(1, 2).click();
  await press('Control+Space');
  assert.equal(await page.locator('#grid td.result-cell-range-selected').count(), 60);
  // Backspace, Ctrl+Z and Ctrl+X have nothing to do.
  await cell(1, 2).click();
  for (const key of ['Backspace', 'Control+z', 'Control+x']) { await press(key); assert.deepEqual([(await state()).editor, await cell(1, 2).textContent()], [undefined, 'v1-0'], key); }
  await press('Shift+F10');
  assert.equal(await page.locator('#result-cell-menu').isVisible(), true);
  await press('Escape');
  assert.equal(await at(), '1:2');
  await press('ContextMenu');
  assert.equal(await page.locator('#result-cell-menu').isVisible(), true);
  await press('Escape');
  await press('Control+f');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'result-find-input');
  await press('Escape');
  assert.deepEqual([await at(), await field()], ['1:2', 'cell-typing-field']);
  // What is pasted goes into the cells from the chosen one on, not into the field.
  const paste = () => page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'one\ttwo'); return document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await paste();
  await settled();
  assert.deepEqual([await cell(1, 2).textContent(), await cell(1, 3).textContent()], ['one', 'two']);
  await press('Delete');
  assert.match(await page.locator('#grid tbody tr').first().getAttribute('class'), /deleted/u);
  // A new row takes nothing that is pasted, and the browser does not write it into the field either.
  await press('Alt+Insert');
  assert.deepEqual([await field(), await paste(), (await state()).editor], ['cell-typing-field', false, undefined]);
  // A deleted row takes no letters, and says so by not being a field.
  await cell(1, 2).click();
  assert.equal(await page.evaluate(() => document.activeElement.localName), 'td');
  assert.deepEqual(errors, []);
});

test('the field for the first letter neither moves the grid nor changes how a cell looks', options, async t => {
  const { page, errors, cell, at } = await gridOf(t, 'select * from wide', { before: wide });
  const look = () => cell(2, 3).evaluate(item => { const range = document.createRange(), text = [...item.childNodes].find(node => node.nodeType === 3); range.selectNodeContents(text); return [item, range].map(part => { const { left, top, width, height } = part.getBoundingClientRect(); return [left, top, width, height].map(Math.round).join(); }); });
  const before = await look();
  await cell(2, 3).click();
  assert.equal(await page.evaluate(() => document.activeElement.className), 'cell-typing-field');
  assert.deepEqual(await look(), before);
  const place = () => page.evaluate(() => [document.getElementById('grid').scrollLeft, document.getElementById('grid').scrollTop]);
  // Scrolled away from the chosen cell, the grid stays where it is when its cell gets the focus again.
  await page.evaluate(() => { document.getElementById('grid').scrollLeft = 260; document.getElementById('grid').scrollTop = 200; });
  await page.evaluate(() => { const cell = document.activeElement.closest('td'); document.activeElement.blur(); cell.focus({ preventScroll: true }); });
  assert.deepEqual([await place(), await at()], [[260, 200], '2:3']);
  // Under the row numbers, which stand still, the chosen cell is hidden like every other one.
  await page.evaluate(() => { document.getElementById('grid').scrollTop = 0; });
  const over = await page.evaluate(() => { const row = document.querySelector('#grid tbody tr:nth-child(2)'), number = row.cells[0].getBoundingClientRect(); return document.elementFromPoint(number.left + number.width / 2, number.top + number.height / 2) === row.cells[0]; });
  assert.equal(over, true);
  // The next arrow brings the chosen cell into sight.
  await page.keyboard.press('ArrowLeft');
  assert.ok((await place())[0] < 260);
  assert.deepEqual(errors, []);
});
