'use strict';

// The gear of a grid: what it shows for the tab of a table and beside the open panel, and that each of its choices does what it says
// (docs/desktop-04970-grid-watched.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');
const { tablePage } = require('./helpers/live-table');
const { ResultsView } = require('../src/results');

const options = { skip: runtime.skip, timeout: 90000 };
const gearOf = page => {
  const gear = page.locator('#output-options'), menu = page.getByRole('menu', { name: 'Options', exact: true }), row = name => menu.getByRole('button', { name }).or(menu.locator('button')).filter({ has: page.getByText(name, { exact: true }) });
  return {
    rows: async () => { await gear.click(); const found = await menu.locator('> *').evaluateAll(items => items.map(item => item.getAttribute('role') === 'separator' ? '-' : [item.getAttribute('aria-checked') === 'true' && '✓', item.querySelector('.result-toolbar-menu-label').textContent, item.querySelector('.result-header-menu-shortcut')?.textContent, item.disabled && 'gray'].filter(Boolean).join(' '))); await page.keyboard.press('Escape'); return found; },
    choose: async name => { await gear.click(); await row(name).first().click(); }
  };
};
const LAST = ['View Query', 'Copy Query to Console gray', 'Copy Query to Clipboard', 'Open Data Views Settings…'];
const numbers = page => page.locator('#grid tbody tr:visible td:nth-child(2)').allTextContents();

test('while the panel is open the gear hides it, and so does Shift+Escape from the grid and from the panel', options, async t => {
  const { page, settled, cell, errors } = await gridOf(t, "select 1 as one, 'x' as two"), { rows, choose } = gearOf(page), panel = page.locator('#result-side-panel');
  await cell(1, 2).click();
  const closed = ['Show Value Editor Shift+Enter', 'Show Aggregate View', '-', 'Paste Format gray', '-', 'Reset View gray', '-', ...LAST];
  assert.deepEqual(await rows(), closed);
  await choose('Show Aggregate View'); await settled();
  assert.deepEqual([await rows(), await panel.isVisible()], [['Hide Value Editor Shift+Escape', ...closed.slice(2)], true]);
  await choose('Hide Value Editor');
  assert.deepEqual([await panel.isVisible(), await rows()], [false, closed]);
  for (const from of ['grid', 'panel']) {
    await cell(1, 2).click(); await page.keyboard.press('Shift+Enter');
    if (from === 'grid') await page.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), true, from);
    await page.keyboard.press('Shift+Escape');
    assert.deepEqual([await panel.isVisible(), await page.evaluate(() => document.activeElement.closest('#grid td')?.cellIndex)], [false, 2], from);
  }
  assert.deepEqual(errors, []);
});

test('the gear of a table puts the row of WHERE and ORDER BY away, and what needs it brings it back', options, async t => {
  const { page, settled, errors, record } = await tablePage(t), { rows, choose } = gearOf(page), bar = page.locator('#table-query-bar'), at = () => page.evaluate(() => document.activeElement.id);
  assert.deepEqual(await rows(), ['Show Value Editor Shift+Enter gray', 'Show Aggregate View gray', '-', '✓ Sort via ORDER BY', '✓ Show Filter', 'Paste Format gray', '-', 'Reset View gray', '-', ...LAST]);
  await page.locator('#table-where').fill('n > 3'); await page.keyboard.press('Enter'); await settled();
  await choose('Show Filter');
  // The condition goes on without its row.
  assert.deepEqual([await bar.isVisible(), (await rows()).includes('Show Filter'), record.tableQuery.where, (await numbers(page))[0]], [false, true, 'n > 3', '4']);
  await page.locator('#grid tbody td:nth-child(2)').first().click();
  await page.keyboard.press('Control+Alt+Shift+F');
  assert.deepEqual([await bar.isVisible(), await at(), await page.inputValue('#table-where')], [true, 'table-where', 'n > 3']);
  await choose('Show Filter'); await choose('Show Filter');
  assert.equal(await bar.isVisible(), true);
  assert.deepEqual(errors, []);
});

test('without Sort via ORDER BY a head sorts the rows on hand, and the text of ORDER BY stays as it is', options, async t => {
  const { page, settled, errors, record, sort, texts, host } = await tablePage(t), { rows, choose } = gearOf(page);
  const mark = () => page.locator('#grid thead th').nth(1).locator('.result-sort-indicator').getAttribute('data-direction');
  await sort(1); await settled(); await sort(1); await settled();
  assert.deepEqual([await texts(), await mark()], [['', 'n DESC'], 'desc']);
  const read = await numbers(page);
  await choose('Sort via ORDER BY');
  assert.deepEqual([(await rows()).slice(3, 4), await mark(), await numbers(page)], [['Sort via ORDER BY'], 'none', read]);
  await sort(1); await settled();
  // The same ten rows the other way round; nothing was read for it.
  assert.deepEqual([await numbers(page), await texts(), await mark(), record.tableQuery.order], [[...read].reverse(), ['', 'n DESC'], 'asc', 'n DESC']);
  await choose('Reset View'); await settled();
  assert.deepEqual([await numbers(page), await texts(), await mark()], [read, ['', 'n DESC'], 'none']);
  await choose('Sort via ORDER BY');
  assert.deepEqual([await mark(), await numbers(page)], ['desc', read]);
  host.send(); await settled();
  assert.deepEqual([await mark(), errors], ['desc', []]);
});

test('Sort via ORDER BY of the settings counts for the tab of a table', options, async t => {
  const { dataEditorPreferences } = ResultsView.prototype;
  t.after(() => { ResultsView.prototype.dataEditorPreferences = dataEditorPreferences; });
  ResultsView.prototype.dataEditorPreferences = function () { return { ...dataEditorPreferences.call(this), sortViaOrderBy: false }; };
  const { page, settled, errors, record, sort, texts } = await tablePage(t);
  assert.equal((await gearOf(page).rows())[3], 'Sort via ORDER BY');
  await sort(1); await settled(); await sort(1); await settled();
  assert.deepEqual([await numbers(page), await texts(), record.tableQuery.order], [Array.from({ length: 10 }, (_, at) => String(10 - at)), ['', ''], '']);
  // The rows of a changed table keep that order, and a change goes to the row that is seen.
  await page.locator('#grid tbody tr').first().locator('td').nth(2).click();
  await page.keyboard.type('changed'); await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter'); await settled(); await settled();
  assert.deepEqual([record.result.rows[9], (await numbers(page))[0], await page.locator('#grid tbody tr').first().locator('td').nth(2).textContent()], [['10', 'changed'], '10', 'changed']);
  assert.deepEqual(errors, []);
});
