'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { consoleOf, pageOf, runtime } = require('./helpers/live-console');

const shots = process.env.RB_PD_SHOTS;

async function panelOf(t, sql, prepare) {
  const console = await consoleOf(t), { page, errors, settled } = await pageOf(t, console.host);
  await prepare?.(console);
  await console.run(sql);
  await settled();
  const keys = async (...list) => { for (const key of list) await page.keyboard.press(key); };
  const cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`);
  const button = name => page.getByRole('navigation', { name: 'Result toolbar' }).getByRole('button', { name, exact: true });
  const state = () => page.evaluate(() => {
    const panel = document.getElementById('result-side-panel'), focus = document.activeElement, selected = document.querySelector('.result-cell-selected');
    return { open: !panel.hidden, tab: panel.querySelector('[role="tab"][aria-selected="true"]')?.textContent, place: document.getElementById('result-side-workspace').dataset.place,
      fields: [...panel.querySelectorAll('.side-field')].map(field => [field.querySelector('label').textContent, field.querySelector('input').value, ['modified', 'wrong-value'].filter(name => field.querySelector('input').classList.contains(name)).join(), field.classList.contains('side-field-current')].join('|')),
      value: panel.querySelector('textarea')?.value, note: panel.querySelector('#side-panel-body > p')?.textContent,
      focus: focus.closest('.side-field') ? 'field ' + focus.closest('.side-field').dataset.column : focus.id === 'side-panel-value' ? 'value' : focus.closest('#grid td') ? 'grid' : focus.id,
      at: selected && [selected.parentElement.sectionRowIndex + 1, selected.cellIndex].join(':') };
  });
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#grid tbody tr')].map(row => [row.className.replace(/result-row-\S+/gu, '').trim(), ...[...row.cells].map(item => item.textContent)].join('|')));
  const off = async () => page.evaluate(() => ['output-revert', 'output-preview', 'output-submit'].filter(id => document.getElementById(id).disabled).join());
  const shot = name => shots && page.screenshot({ path: path.join(shots, name + '.png') });
  return { ...console, page, errors, settled, keys, cell, button, state, rows, off, shot };
}
const pick = (state, ...names) => Object.fromEntries(names.map(name => [name, state[name]]));

test('the side panel shows and changes the record and the value of the selected cell', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { page, errors, settled, keys, cell, button, state, rows, off, read, shot } = await panelOf(t, 'select id, label, weight from crate order by id');
  assert.equal((await state()).open, false);
  // Record View opens the panel without a selected cell, and closes it.
  await button('Record View').click();
  assert.deepEqual(pick(await state(), 'open', 'tab', 'place', 'note', 'fields'), { open: true, tab: 'Record', place: 'right', note: 'Nothing to show', fields: [] });
  assert.equal(await button('Record View').getAttribute('aria-pressed'), 'true');
  await page.locator('#side-tab-value').click();
  assert.equal((await state()).note, 'No cell selected');
  assert.equal(await page.locator('#side-panel-expression').isVisible(), false);
  await button('Record View').click();
  assert.equal((await state()).open, false);

  await cell(1, 2).click();
  await button('Record View').click();
  assert.deepEqual(pick(await state(), 'tab', 'fields', 'focus', 'at'), { tab: 'Record', fields: ['id|1||false', 'label|pears||true', 'weight|2.0||false'], focus: 'field 1', at: '1:2' });
  await shot('side-record');
  // Every character changes the cell; the caret stands before the old text. Enter and Tab go round the fields, and the grid follows.
  await keys('x', 'y');
  assert.deepEqual([await rows(), (await state()).fields[1]], [['updated||1|xypears|2.0', '|2|2|plums|3.0', '|3|3|figs|4.0'], 'label|xypears|modified|true']);
  assert.equal(await off(), '');
  await keys('Enter');
  assert.deepEqual(pick(await state(), 'focus', 'at'), { focus: 'field 2', at: '1:3' });
  await keys('Tab', 'Shift+Tab', 'Enter');
  assert.deepEqual(pick(await state(), 'focus', 'at'), { focus: 'field 0', at: '1:1' });
  // What is no number stays, marked, and holds Submit back until it is one.
  await keys('r');
  assert.deepEqual([await rows(), (await state()).fields[0], await off()], [['wrong|1|r1|xypears|2.0', '|2|2|plums|3.0', '|3|3|figs|4.0'], 'id|r1|wrong-value|true', 'output-submit']);
  await shot('side-wrong');
  await button('Preview Pending Changes').click();
  assert.match(await page.locator('#review-sql').textContent(), /id \(INTEGER\): r1/u);
  assert.equal(await page.locator('#apply').isDisabled(), true);
  await keys('Escape');
  assert.equal(await page.locator('#review-panel').isVisible(), false);
  await cell(2, 2).click();
  assert.equal((await rows())[0], 'wrong|1|r1|xypears|2.0');
  assert.deepEqual((await state()).fields, ['id|2||false', 'label|plums||true', 'weight|3.0||false']);
  await cell(1, 1).click();
  await keys('Control+Alt+z');
  assert.deepEqual([(await rows())[0], await off()], ['updated||1|xypears|2.0', '']);

  // Escape goes back to the grid and leaves the value; Shift+Enter opens Value on the same cell.
  await page.locator('[data-column="2"] input').click();
  await keys('End', '5', 'Escape');
  assert.deepEqual([pick(await state(), 'focus', 'at', 'open'), (await rows())[0]], [{ focus: 'grid', at: '1:3', open: true }, 'updated||1|xypears|2.05']);
  await cell(3, 2).click();
  await keys('Shift+Enter');
  assert.deepEqual(pick(await state(), 'tab', 'value', 'focus'), { tab: 'Value', value: 'figs', focus: 'value' });
  // All of the text is selected.
  assert.deepEqual(await page.evaluate(() => { const { selectionStart, selectionEnd } = document.activeElement; return [selectionStart, selectionEnd]; }), [0, 4]);
  await keys('Home', 'a', 'Enter', 'b');
  assert.equal((await state()).value, 'a\nbfigs');
  assert.equal(await cell(3, 2).textContent(), 'a⏎bfigs');
  await page.locator('#side-tab-record').click();
  assert.equal((await state()).fields[1], 'label|a bfigs|modified|true');
  // The field shows one line; typing at its end keeps the break.
  await page.locator('[data-column="1"] input').click();
  await keys('End', '!');
  await page.locator('[data-column="1"] .side-field-expand').click();
  assert.deepEqual(pick(await state(), 'tab', 'value', 'focus'), { tab: 'Value', value: 'a\nbfigs!', focus: 'value' });
  await shot('side-value');
  // SQL Expression Mode turns the text into SQL and back.
  const expression = page.getByRole('button', { name: 'SQL Expression Mode' });
  await cell(2, 2).click();
  await page.locator('#side-panel-value').fill("upper('plum')");
  await expression.click();
  assert.equal(await expression.getAttribute('aria-pressed'), 'true');
  assert.equal(await cell(2, 2).evaluate(item => item.classList.contains('sql-expression')), true);
  await button('Submit').click();
  await settled();
  assert.deepEqual(await read('select id, label, weight from crate order by id'), ['1|xypears|2.05', '2|PLUM|3.0', '3|a\nbfigs!|4.0']);
  assert.deepEqual(pick(await state(), 'open', 'tab', 'value'), { open: true, tab: 'Value', value: 'PLUM' });
  await page.locator('#side-panel-hide').click();
  assert.deepEqual(pick(await state(), 'open', 'focus'), { open: false, focus: 'grid' });
  assert.deepEqual(errors, []);
});

test('Aggregates, the place of the panel and the layout of Record', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { page, errors, settled, keys, cell, state, run, kept, host, shot } = await panelOf(t, 'select id, label, weight from crate order by id');
  const aggregates = () => page.evaluate(() => [...document.querySelectorAll('#side-panel-aggregates tr')].map(row => [...row.cells].map(item => item.textContent).join(' ')));
  const option = async name => { await page.locator('#side-panel-options').click(); await page.locator('#result-toolbar-menu button', { hasText: name }).first().click(); };
  const options = async () => { await page.locator('#side-panel-options').click(); const list = await page.locator('#result-toolbar-menu button').evaluateAll(items => items.map(item => item.querySelector('.result-toolbar-menu-label').textContent)); await keys('Escape'); return list; };
  await cell(1, 3).click();
  await cell(3, 3).click({ modifiers: ['Shift'] });
  await cell(3, 3).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Show Aggregate View' }).click();
  assert.deepEqual(await aggregates(), ['AVG 3', 'COEFFICIENT_OF_VARIATION 27.22%', 'COLS 1', 'COUNT 3', 'COUNT_NUMS 3', 'MAX 4', 'MEDIAN 3', 'MIN 2', 'ROWS 3', 'SUM 9']);
  await shot('side-aggregates');
  const sideways = () => page.locator('#side-panel-body').evaluate(item => item.scrollWidth - item.clientWidth);
  assert.equal(await sideways(), 0);
  await cell(2, 2).click();
  assert.deepEqual((await aggregates()).slice(0, 4), ['AVG Not enough values', 'COEFFICIENT_OF_VARIATION Not enough values', 'COLS 1', 'COUNT 1']);
  await option('COLS');
  assert.equal((await aggregates()).length, 9);
  await option('Disable All Aggregators');
  assert.deepEqual(await aggregates(), []);
  await option('Enable All Aggregators');
  assert.equal((await aggregates()).length, 10);
  await option('AVG');
  // Under the grid the panel is as high as its tab needs, and rows stay in sight.
  // The menu opens on its first row although others carry a mark, so Enter alone moves the panel.
  await page.locator('#side-panel-options').click();
  assert.equal(await page.evaluate(() => document.activeElement.querySelector('.result-toolbar-menu-label').textContent), 'Move to Bottom');
  await page.keyboard.press('Enter');
  const boxes = () => page.evaluate(() => [document.getElementById('grid'), document.getElementById('result-side-panel')].map(item => { const { top, left, width, height } = item.getBoundingClientRect(); return { top, left, width, height }; }));
  let [grid, panel] = await boxes();
  assert.ok(panel.top >= grid.top + grid.height - 1 && panel.width === grid.width && grid.height >= 88, JSON.stringify([grid, panel]));
  await shot('side-bottom');
  assert.equal(await sideways(), 0);
  assert.deepEqual(kept.get('rocketbrain.database.sidePanel'), { place: 'bottom', off: ['AVG'] });
  assert.match(host.panelView.webview.html, /data-side-place="right" data-side-off=""/u);
  assert.deepEqual(host.sidePanel(), { place: 'bottom', off: ['AVG'] });
  await option('Move to Right');
  [grid, panel] = await boxes();
  assert.ok(Math.abs(panel.width - 330) < 2 && panel.left >= grid.left + grid.width - 1, JSON.stringify([grid, panel]));

  // Two columns for as long as the panel is open.
  await keys('Escape');
  await cell(2, 2).click();
  await keys('Control+Shift+Enter');
  assert.deepEqual(pick(await state(), 'tab', 'focus'), { tab: 'Record', focus: 'field 1' });
  assert.deepEqual(await options(), ['Move to Bottom', 'Change to Two Column Layout']);
  await option('Change to Two Column Layout');
  const beside = () => page.evaluate(() => { const label = document.querySelector('.side-field label').getBoundingClientRect(), input = document.querySelector('.side-field input').getBoundingClientRect(); return input.left >= label.right && input.top < label.bottom; });
  assert.equal(await beside(), true);
  await shot('side-two');
  assert.deepEqual(await options(), ['Move to Bottom', 'Change to One Column Layout']);
  await page.locator('#side-panel-hide').click();
  await keys('Control+Shift+Enter');
  assert.equal(await beside(), false);

  // Several rows: Record shows the first, Value the cell that was pressed last. The same statement again keeps the panel.
  await cell(1, 2).click();
  await cell(3, 2).click({ modifiers: ['Shift'] });
  assert.equal((await state()).fields[1], 'label|pears||true');
  await page.locator('#side-tab-value').click();
  assert.equal((await state()).value, 'figs');
  await run('select id, label, weight from crate order by id');
  await settled();
  assert.deepEqual(host.history.map(record => record.takesPlaceOf), [1]);
  assert.deepEqual(pick(await state(), 'open', 'tab'), { open: true, tab: 'Value' });
  assert.deepEqual(errors, []);
});

test('rows that cannot be changed are shown all the same, and a null has no text', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { page, errors, keys, cell, state, rows } = await panelOf(t, 'select b, count(*) as times from loose group by b order by b');
  await cell(1, 1).click();
  await keys('Shift+Enter');
  assert.deepEqual(pick(await state(), 'open', 'value', 'focus'), { open: true, value: '', focus: 'value' });
  assert.equal(await page.locator('#side-panel-value').getAttribute('placeholder'), '<null>');
  await keys('q');
  assert.equal((await state()).value, '');
  await page.locator('#side-tab-record').click();
  assert.deepEqual((await state()).fields, ['b|||true', 'times|1||false']);
  assert.equal(await page.locator('.side-field input').first().evaluate(input => input.readOnly), true);
  assert.deepEqual(await rows(), ['|1|<null>|1', '|2|x|2']);
  assert.deepEqual(errors, []);
});
