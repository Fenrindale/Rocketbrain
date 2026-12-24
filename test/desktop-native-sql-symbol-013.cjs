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

async function exerciseSqlSymbol(page, step) {
  await openSqlFixture(page, name);
  await placeCursor(page, source, 0);
  const window = page.getByRole('dialog', { name: 'Search Everywhere' });
  await page.keyboard.press('Control+Alt+Shift+n');
  await window.getByRole('tab', { name: 'Code', exact: true, selected: true }).waitFor({ timeout: 12000 });
  const typed = await window.getByRole('textbox', { name: 'Search Everywhere query' }).inputValue();
  if (typed !== '') throw Error('The field of Search Everywhere is not empty: ' + typed);
  if (await page.locator('.quick-input-widget:visible').count()) throw Error('An input of its own opened beside Search Everywhere.');
  await page.keyboard.press('Escape');
  await window.waitFor({ state: 'detached', timeout: 5000 });
  step(label, 'Search Everywhere opened on its Code tab with an empty field.');
}

module.exports = { label, seedSqlSymbol, exerciseSqlSymbol };
