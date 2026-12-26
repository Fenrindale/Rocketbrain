'use strict';

// Reset View of the gear, and the rows of the column menu that hide, show and pin (docs/desktop-04970-grid-typing.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');
const { tablePage } = require('./helpers/live-table');

const options = { skip: runtime.skip, timeout: 60000 }, sql = 'select id, label, weight from crate order by id';

const partsOf = page => ({
  heads: () => page.locator('#grid thead th[data-result-column]').evaluateAll(heads => heads.map(head => `${head.dataset.resultColumn}:${Math.round(head.getBoundingClientRect().width)}${head.classList.contains('result-pinned') ? ' pinned' : ''}`)),
  first: async column => page.locator('#grid tbody tr:visible td:not(.row-number)').evaluateAll((cells, wanted) => cells.filter(cell => cell.dataset.resultColumn === String(wanted)).map(cell => cell.textContent), column),
  row: async (menu, name) => { await page.getByRole('menuitem', { name, exact: true }).or(page.getByRole('menuitemcheckbox', { name, exact: true })).or(page.getByRole('menuitemradio', { name, exact: true })).first().click(); },
  gear: async name => { await page.locator('#output-options').click(); await page.getByRole('menuitem', { name, exact: true }).click(); },
  canReset: async () => { await page.locator('#output-options').click(); const on = await page.getByRole('menuitem', { name: 'Reset View', exact: true }).isEnabled(); await page.keyboard.press('Escape'); return on; },
  show: async name => { await page.locator('#output-view-as').click(); await page.locator('#result-toolbar-menu button').filter({ has: page.getByText(name, { exact: true }) }).first().click(); },
  /** Moves a column up in Manage Columns, which is the place of a column for the grid too. */
  up: async (name, by = 1) => { await page.locator('#grid thead th[data-result-column]').first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Manage Columns…' }).click(); await page.locator(`#result-column-list [role="option"][aria-label="${name}"]`).focus(); for (let turn = 0; turn < by; turn++) await page.keyboard.press('Alt+ArrowUp'); await page.keyboard.press('Escape'); },
  head: async (column, name) => { await page.locator(`#grid thead th[data-result-column="${column}"]`).click({ button: 'right' }); await page.locator('#result-header-menu button').filter({ has: page.getByText(name, { exact: true }) }).first().click(); },
  headRows: async column => { await page.locator(`#grid thead th[data-result-column="${column}"]`).click({ button: 'right' }); const rows = await page.locator('#result-header-menu button:enabled > span:first-child').allTextContents(); await page.keyboard.press('Escape'); return rows; },
  drag: async (column, by) => { const box = await page.locator(`#grid thead th[data-result-column="${column}"] .result-column-resizer`).boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + 5); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + by, box.y + 5, { steps: 3 }); await page.mouse.up(); },
});

test('Hide Other Columns leaves one column, and pinned columns can be let go one by one or all at once', options, async t => {
  const { page, errors } = await gridOf(t, sql), { heads, head, headRows } = partsOf(page), names = async () => (await heads()).map(text => text.replace(/:\d+/u, ''));
  assert.deepEqual((await headRows(1)).filter(name => /Pin|Hide|Show All/u.test(name)), ['Pin Column', 'Pin Columns Up to Here', 'Hide Column', 'Hide Other Columns']);
  await head(1, 'Hide Other Columns');
  assert.deepEqual(await names(), ['1']);
  assert.deepEqual((await headRows(1)).filter(name => /Pin|Hide|Show All/u.test(name)), ['Show All Columns']);
  await head(1, 'Show All Columns');
  assert.deepEqual(await names(), ['0', '1', '2']);
  await head(2, 'Pin Column'); await head(1, 'Pin Column');
  assert.deepEqual((await names()).filter(name => name.endsWith('pinned')).length, 2);
  assert.deepEqual((await headRows(1)).filter(name => /pin/iu.test(name)), ['Unpin Column', 'Unpin All Columns']);
  await head(1, 'Unpin Column');
  assert.deepEqual(await names(), ['2 pinned', '0', '1']);
  assert.deepEqual((await headRows(1)).filter(name => /unpin/iu.test(name)), ['Unpin All Columns'], 'a free column names all of them as long as one is pinned');
  await head(1, 'Unpin All Columns');
  assert.deepEqual(await names(), ['0', '1', '2']);
  assert.deepEqual(errors, []);
});

test('Reset View is gray until there is something to put back, and stays on as long as a column is pinned', options, async t => {
  const { page, errors } = await gridOf(t, sql), { heads, gear, head, drag, up, canReset, show } = partsOf(page), start = await heads();
  assert.equal(await canReset(), false);
  for (const change of [() => head(2, 'Hide Column'), () => head(1, 'Descending'), () => drag(1, 50), () => up('weight', 2)]) {
    await change();
    assert.equal(await canReset(), true);
    assert.notDeepEqual([await heads(), await page.locator('#grid tbody tr:first-child').innerText()], [start, '1\n1\npears\n2.0']);
    await gear('Reset View');
    assert.deepEqual([await heads(), await canReset()], [start, false]);
  }
  await head(1, 'Pin Column');
  await gear('Reset View');
  assert.deepEqual([(await heads())[0], await canReset()], [start[1] + ' pinned', true]);
  await show('Tree');
  assert.equal(await canReset(), false, 'the tree has no columns to put back');
  assert.deepEqual(errors, []);
});

test('Transpose, Tree and Text show the columns in the order of the result while one of them is pinned', options, async t => {
  const { page, errors } = await gridOf(t, sql), { head, show } = partsOf(page);
  await head(2, 'Pin Column');
  await show('Transpose');
  assert.deepEqual(await page.locator('#grid tbody th').allTextContents(), ['id', 'label', 'weight']);
  await show('Tree');
  await page.locator('#grid summary').first().click();
  await page.locator('#grid details[open] dt').first().waitFor();
  assert.deepEqual(await page.locator('#grid details[open] dt').allTextContents(), ['id', 'label', 'weight']);
  await show('Text');
  assert.match(await page.locator('#grid pre').textContent(), /^"id"\t"label"\t"weight"\n/u);
  assert.deepEqual(errors, []);
});

test('Reset View brings back the hidden columns, the first widths and the order of the rows, and leaves the rest', options, async t => {
  const { page, errors, cell, at } = await gridOf(t, sql), { heads, first, gear, head, drag } = partsOf(page), start = await heads();
  await head(0, 'Pin Column');
  await drag(1, 90);
  await head(1, 'Descending');
  await head(2, 'Hide Column');
  await cell(2, 2).click();
  const changed = await heads();
  assert.deepEqual([changed.length, changed[0], changed[1] !== start[1], await first(1)], [2, start[0] + ' pinned', true, ['plums', 'pears', 'figs']]);
  await gear('Reset View');
  // The chosen cell is the same one, "pears", in the row where it stands now.
  assert.deepEqual([await heads(), await first(1)], [[start[0] + ' pinned', start[1], start[2]], ['pears', 'plums', 'figs']]);
  assert.equal(await page.locator('#grid td.result-cell-selected').textContent(), 'pears');
  assert.deepEqual(errors, []);
});

test('Reset View leaves the local filter, and works the same while the rows are transposed or shown as text', options, async t => {
  const { page, errors } = await gridOf(t, sql), { heads, first, gear, head, drag, show } = partsOf(page), mode = () => page.locator('#result-view').inputValue();
  await page.locator('#grid tbody tr:nth-child(2) td:nth-child(3)').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Local Filter By Cell Value' }).click();
  await drag(1, 60);
  await head(2, 'Hide Column');
  const before = await heads();
  assert.deepEqual(await first(1), ['plums']);
  await show('Transpose');
  assert.deepEqual([await mode(), await page.locator('#grid tbody th').allTextContents()], ['transpose', ['id', 'label']]);
  await gear('Reset View');
  assert.deepEqual([await mode(), await page.locator('#grid tbody th').allTextContents()], ['transpose', ['id', 'label', 'weight']]);
  await show('Transpose');
  assert.deepEqual([(await heads()).length, (await heads())[1] === before[1], await first(1)], [3, false, ['plums']]);
  await head(0, 'Hide Column');
  await show('Text');
  await gear('Reset View');
  assert.deepEqual([await mode(), (await page.locator('#grid pre').textContent()).startsWith('"id"')], ['text', true]);
  assert.deepEqual(errors, []);
});

test('Reset View of a table takes the text of ORDER BY away and keeps that of WHERE', options, async t => {
  const { page, errors, settled, texts, enter, record } = await tablePage(t), { gear, first } = partsOf(page);
  await page.locator('#table-where').click(); await enter('n > 3'); await settled();
  await page.locator('#table-order').click(); await enter('n desc'); await settled();
  assert.deepEqual([await texts(), (await first(0))[0]], [['n > 3', 'n desc'], '25']);
  await gear('Reset View'); await settled();
  assert.deepEqual([await texts(), (await first(0))[0], record.tableQuery.order], [['n > 3', ''], '4', '']);
  assert.deepEqual(errors, []);
});

test('Reset View of a table leaves an ORDER BY that names no column by itself, and empties one that does', options, async t => {
  const { page, errors, settled, texts, enter, record } = await tablePage(t), { gear, head, heads, first, canReset } = partsOf(page);
  await page.locator('#table-order').click(); await enter('length(label) desc'); await settled();
  assert.deepEqual([await canReset(), (await first(0))[0]], [false, '10']);
  await head(1, 'Hide Column');
  await gear('Reset View'); await settled();
  assert.deepEqual([await texts(), (await heads()).length, (await first(0))[0]], [['', 'length(label) desc'], 2, '10']);
  await page.locator('#table-order').fill(''); await page.locator('#table-order').click(); await enter('n desc, length(label)'); await settled();
  assert.deepEqual([(await first(0))[0], await canReset()], ['25', true]);
  await gear('Reset View'); await settled();
  assert.deepEqual([await texts(), (await first(0))[0], record.tableQuery.order], [['', ''], '1', '']);
  assert.deepEqual(errors, []);
});

test('Reset View waits for a sorting that is still being read, so that it does not come back behind it', options, async t => {
  const { page, errors, settled, texts, enter, record, hold } = await tablePage(t), { gear, first } = partsOf(page), row = page.getByRole('menuitem', { name: 'Reset View', exact: true });
  const letGo = hold();
  await page.locator('#table-order').click(); await enter('n desc');
  await page.locator('#output-options').click();
  assert.equal(await row.isDisabled(), true);
  await page.keyboard.press('Escape');
  letGo(); await settled(); await settled();
  assert.deepEqual([await texts(), (await first(0))[0]], [['', 'n desc'], '25']);
  await gear('Reset View'); await settled();
  assert.deepEqual([await texts(), (await first(0))[0], record.tableQuery.order], [['', ''], '1', '']);
  assert.deepEqual(errors, []);
});

test('a head that is dragged over another one takes its column there, and Reset View brings it back', options, async t => {
  const { page, errors, texts } = await gridOf(t, sql), { heads, head, gear, canReset } = partsOf(page), order = async () => (await heads()).map(text => text.replace(/:\d+/u, ''));
  const move = async (from, to, share) => {
    const [one, other] = await Promise.all([from, to].map(column => page.locator(`#grid thead th[data-result-column="${column}"]`).boundingBox()));
    await page.mouse.move(one.x + 12, one.y + 8); await page.mouse.down(); await page.mouse.move(one.x + 20, one.y + 8); await page.mouse.move(other.x + other.width * share, other.y + 8, { steps: 3 }); await page.mouse.up();
  };
  await move(0, 0, 0.5);
  assert.deepEqual([await order(), await canReset()], [['0', '1', '2'], false], 'a small way inside of its own head is a press');
  await move(0, 2, 0.4);
  assert.deepEqual([await order(), await texts(1), await canReset()], [['1', '2', '0'], ['pears', 'plums', 'figs'], true]);
  await move(0, 1, 0.4);
  assert.deepEqual(await order(), ['0', '1', '2']);
  // A pinned column stays among the pinned ones.
  await head(1, 'Pin Column');
  await move(1, 2, 0.5);
  assert.deepEqual(await order(), ['1 pinned', '0', '2']);
  await move(2, 0, 0.5);
  assert.deepEqual(await order(), ['1 pinned', '2', '0']);
  await gear('Reset View');
  assert.deepEqual(await order(), ['1 pinned', '0', '2']);
  assert.equal(await page.locator('#grid thead th[style*="--vscode-focusBorder"]').count(), 0);
  assert.deepEqual(errors, []);
});
