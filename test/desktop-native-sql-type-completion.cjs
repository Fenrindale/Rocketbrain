'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-type-shortcut.sql';
const source = 'SELECT probe.id FROM transaction_probe probe WHERE probe.id = v;';
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSqlTypeShortcut(project) {
  fs.writeFileSync(path.join(project, file), source + '\n', { flag: 'wx' });
}

async function exerciseSqlTypeShortcut(page, step) {
  await openSqlFixture(page, file);
  const prefix = 'probe.id = v';
  await placeCursor(page, prefix, prefix.length);
  await page.keyboard.press('Control+Shift+Space');
  await picker(page).getByText('SQL Type-Matching Completion', { exact: true }).waitFor({ timeout: 10000 });
  await picker(page).getByText('version', { exact: true }).waitFor({ timeout: 10000 });
  if (await picker(page).getByText('value_text', { exact: true }).count() !== 0) {
    throw Error('The live character column was offered against an integer comparison.');
  }
  await picker(page).getByText('version', { exact: true }).click({ timeout: 10000 });
  const expected = /WHERE\s+probe\.id\s+=\s+\x60probe\x60\.\x60version\x60;/;
  await page.locator('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line:visible')
    .filter({ hasText: expected }).first().waitFor({ timeout: 10000 });
  step('Database SQL editor → Ctrl+Shift+Space',
    'Filtered the live integer comparison to the matching column, excluded VARCHAR and inserted the qualified choice.');
}

module.exports = { seedSqlTypeShortcut, exerciseSqlTypeShortcut };
