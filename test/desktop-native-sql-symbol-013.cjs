'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const name = 'sql-symbol-013.sql';
const source = 'SELECT id FROM transaction_probe;';
const label = 'Database SQL editor → Ctrl+Alt+Shift+N';

function seedSqlSymbol(project) {
  fs.writeFileSync(path.join(project, name), source + '\n', { flag: 'wx' });
}

async function exerciseSqlSymbol(page, step, schema) {
  await openSqlFixture(page, name);
  await placeCursor(page, source, 0);
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Alt+Shift+n');
  await picker.locator('.quick-input-title').getByText('Go to SQL Symbol', { exact: true }).waitFor({ timeout: 12000 });
  await picker.locator('input').first().fill('transaction_probe');
  await page.keyboard.press('Enter');
  await picker.locator('.quick-input-title').getByText('SQL Symbols', { exact: true }).waitFor({ timeout: 18000 });
  await picker.getByText(schema + '.transaction_probe', { exact: true }).first().click({ timeout: 12000 });
  const editor = page.locator('[id="workbench.parts.editor"]');
  await editor.getByRole('tab', { name: /transaction_probe\.table\.sql/, selected: true }).first().waitFor({ timeout: 18000 });
  await editor.locator('.monaco-editor .view-line:visible').filter({ hasText: /CREATE\s+TABLE.*transaction_probe/ })
    .first().waitFor({ timeout: 10000 });
  step(label, 'Found the actual catalog table by name and opened its live CREATE TABLE definition.');
}

module.exports = { label, seedSqlSymbol, exerciseSqlSymbol };
