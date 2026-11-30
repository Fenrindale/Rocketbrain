'use strict';

const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const quickInput = page => page.locator('.quick-input-widget:visible').first();
const tree = page => page.locator('[id="workbench.parts.sidebar"] .monaco-list .monaco-list-row.focused');

async function exerciseSqlExplorerReveal(page, step) {
  const editors = page.locator('[id="workbench.parts.editor"]');
  const editor = editors.locator('.monaco-editor.focused:visible').first();
  await editors.getByRole('tab', { name: /\bdeclaration-shortcut\.sql\b/, selected: true }).waitFor({ timeout: 10000 });
  const focusColumn = async () => {
    await placeCursor(page, 'SELECT value_text', 'SELECT '.length);
    await editor.locator('.view-line').filter({ hasText: /SELECT\s+value_text/ }).first().waitFor({ timeout: 10000 });
  };
  await focusColumn();
  await page.keyboard.press('Control+g');
  const lineInput = quickInput(page).locator('input').first();
  await lineInput.waitFor({ timeout: 10000 });
  assert.match(await lineInput.inputValue(), /^:/);
  await page.keyboard.press('Escape');
  await quickInput(page).waitFor({ state: 'hidden', timeout: 10000 });
  step('SQL editor → Ctrl+G', 'Opened the text editor’s Go to Line input while SQL had keyboard focus.');

  await focusColumn();
  await page.keyboard.press('Alt+Shift+b');
  await tree(page).getByText('value_text', { exact: true }).waitFor({ timeout: 12000 });
  step('SQL column reference → Alt+Shift+B', 'Focused the referenced value_text column in Database Explorer.');
}

async function exerciseGridKeys(page, frame, config, step) {
  const cells = (row) => frame.locator(`#grid tr[data-result-row-index="${row - 1}"] [data-result-cell]`);
  const label = cells(1).nth(1), secondVersion = cells(2).nth(2);
  await label.click({ timeout: 10000 });
  await page.keyboard.press('Control+g');
  const picker = frame.locator('#result-row-picker[open]');
  await picker.waitFor({ timeout: 10000 });
  assert.equal(await quickInput(page).isVisible(), false);
  await picker.locator('input').fill('3:2');
  await page.keyboard.press('Control+Enter');
  assert.equal(await picker.isVisible(), true);
  await page.keyboard.press('Enter');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  assert.equal(await secondVersion.evaluate(cell => cell === document.activeElement), true);
  step('Result grid → Ctrl+G', 'Accepted column:row input 3:2 and focused the third visible column in row two. Modified Enter left the dialog open.');

  await page.keyboard.press('Alt+Shift+b');
  await tree(page).getByText('version', { exact: true }).waitFor({ timeout: 12000 });
  step('Result grid → Alt+Shift+B', 'Focused the selected result column in the live Database Explorer.');

  const nullable = cells(1).nth(3), version = cells(1).nth(2);
  await nullable.click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+n');
  await nullable.filter({ hasText: /^NULL$/ }).waitFor({ timeout: 10000 });
  await version.click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+d');
  await version.filter({ hasText: /^DEFAULT$/ }).waitFor({ timeout: 10000 });

  const connection = await mysql.createConnection(config);
  const read = async () => (await connection.query('SELECT version,keymap_search_probe FROM transaction_probe WHERE id=1'))[0][0];
  try {
    assert.deepEqual({ ...await read() }, { version: 7, keymap_search_probe: 'grid-refresh-witness' });
    await page.keyboard.press('Control+Alt+Shift+Enter');
    await frame.locator('#review-sql').filter({ hasText: /version.?'?=DEFAULT/i }).waitFor({ timeout: 10000 });
    assert.match(await frame.locator('#review-sql').textContent(), /keymap_search_probe.?'?=\?/i);
    await frame.locator('#review-panel').focus();
    await page.keyboard.press('Control+Alt+Shift+Enter');
    await frame.locator('#edit-status').filter({ hasText: 'Changes committed.' }).waitFor({ timeout: 10000 });
    assert.deepEqual({ ...await read() }, { version: 0, keymap_search_probe: null });
  } finally {
    await connection.end();
  }
  step('Result grid → Ctrl+Alt+N', 'Staged SQL NULL and confirmed it after reviewed commit from a separate database connection.');
  step('Result grid → Ctrl+Alt+D', 'Staged SQL DEFAULT and confirmed the column changed from 7 to its server default of 0 after reviewed commit.');
}

module.exports = { exerciseSqlExplorerReveal, exerciseGridKeys };
