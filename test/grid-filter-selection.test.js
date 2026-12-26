'use strict';

// What is chosen while a local filter shows other rows, in a grid that draws every row and in one that draws the seen ones only
// (docs/desktop-04970-grid-watched.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { gridOf, runtime } = require('./helpers/grid-page');

const options = { skip: runtime.skip, timeout: 90000 };

/** Rows of five cities in turn, and a hand that ticks a city in the filter of its column or takes the tick away. */
async function citiesOf(t, rows) {
  const made = await gridOf(t, 'select * from many order by id', { maxRows: rows, service: { mostRows: 20000 },
    before: ['create table many(id integer primary key, city text)', `insert into many with recursive c(i) as (select 1 union all select i + 1 from c where i < ${rows}) select i, 'city ' || (i % 5) from c`] }), { page, settled } = made;
  await page.locator('#query-page-size').click();
  await page.getByRole('menuitemradio', { name: 'All', exact: true }).click();
  await settled();
  const popup = page.locator('#result-local-filter-popup'), shown = '#grid tbody tr[data-result-row-index]:visible';
  const filter = async city => {
    await page.locator('#grid .result-local-filter-icon').nth(1).click();
    await popup.locator('#result-local-filter-search').fill(city);
    await popup.locator('#result-local-filter-select-all').click();
    await page.keyboard.press('Escape');
    await settled();
  };
  return { ...made, filter, ids: page.locator(`${shown} td:nth-child(2)`) };
}

for (const rows of [60, 12000]) {
  test(`a filter over ${rows} rows takes what it hides out of the selection, and what it shows into a selection of everything`, options, async t => {
    const { page, settled, errors, filter, ids } = await citiesOf(t, rows), panel = page.locator('#side-panel-body');
    const seen = () => ids.evaluateAll(cells => cells.slice(0, 10).map(cell => cell.textContent + (cell.matches('.result-cell-range-selected') ? '+' : '')));
    const figure = async name => { const found = new RegExp(`${name}\\s*([\\d.,]+)`, 'u').exec(await panel.innerText()); return found && Number(found[1].replaceAll(',', '')); };
    await filter('city 1');
    await ids.first().focus();
    await page.keyboard.press('Control+a');
    await page.locator('#output-options').click();
    await page.getByRole('menuitem', { name: 'Show Aggregate View', exact: true }).click();
    await settled();
    assert.equal(await figure('COUNT'), rows / 5 * 2);
    await filter('city 2');
    assert.deepEqual([await seen(), await figure('COUNT')], [[1, 2, 6, 7, 11, 12, 16, 17, 21, 22].map(id => id + '+'), rows / 5 * 4]);
    // One cell goes with its row, and nothing is chosen then.
    await ids.first().click();
    await settled();
    assert.equal(await figure('SUM'), 1);
    await filter('city 1');
    assert.deepEqual([(await seen()).slice(0, 2), await figure('SUM')], [['2', '7'], null]);
    assert.deepEqual(errors, []);
  });

  test(`the chosen cell comes back with its row in a grid of ${rows} rows, and Tab finds a cell without it`, options, async t => {
    const { page, errors, filter, ids } = await citiesOf(t, rows), chosen = () => page.locator('#grid .result-cell-selected:visible').allTextContents();
    const stops = () => page.locator('#grid tbody td[tabindex="0"]:visible').allTextContents();
    await ids.nth(2).click();
    await filter('city 2');
    assert.deepEqual([await ids.first().textContent(), await chosen(), await stops()], ['2', [], ['2']]);
    await filter('city 3');
    assert.deepEqual([await ids.nth(1).textContent(), await chosen()], ['3', ['3']]);
    await ids.nth(1).focus();
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await chosen(), ['7']);
    assert.deepEqual(errors, []);
  });
}
