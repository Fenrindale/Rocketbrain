'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-second-completion-shortcut.sql';
const common = 'rb_native_completion_';
const local = common + 'local';
const prefix = 'WITH ' + local + ' AS (SELECT 1) SELECT * FROM ' + common;
const table = 'rb_native_completion_probe';
const schema = 'rocketbrain_related';

function seedSqlSecondCompletionFixture(project) {
  fs.writeFileSync(path.join(project, file), prefix + ';\n', { flag: 'wx' });
}

async function seedSqlSecondCompletionDatabase(connection) {
  await connection.query('CREATE TABLE rocketbrain_related.rb_native_completion_probe (id INT PRIMARY KEY)');
}

async function exerciseSqlSecondCompletion(page, step) {
  await openSqlFixture(page, file);
  await placeCursor(page, prefix, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.locator('[id="workbench.parts.statusbar"]').getByText(`Ln 1, Col ${prefix.length + 1}`, { exact: true })
    .first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Space');
  const suggestions = page.locator('.suggest-widget.visible:visible').first();
  await suggestions.getByText(local, { exact: true }).waitFor({ timeout: 10000 });
  if (await suggestions.getByText(table, { exact: true }).count()) throw Error('Ordinary SQL completion leaked the cross-schema fixture.');
  await page.keyboard.press('Control+Alt+Space');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('SQL Second Basic Completion', { exact: true }).waitFor({ timeout: 10000 });
  await picker.getByText(schema + ' · Table', { exact: true }).waitFor({ timeout: 10000 });
  await picker.getByText(table, { exact: true }).click({ timeout: 10000 });
  const editor = page.locator('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line:visible');
  await editor.filter({ hasText: 'SELECT * FROM `rocketbrain_related`.`rb_native_completion_probe`;' })
    .first().waitFor({ timeout: 10000 });
  step('Database SQL editor → Ctrl+Alt+Space',
    'Ordinary completion offered the local CTE. Second Basic Completion opened while it was visible, added the live cross-schema table and inserted its exact qualified name.');
}

module.exports = { seedSqlSecondCompletionFixture, seedSqlSecondCompletionDatabase, exerciseSqlSecondCompletion };
