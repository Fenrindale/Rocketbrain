'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const filename = 'database-generate-017.sql';
const opening = 'SELECT * FROM people;';
const proofLabels = { D009: 'Database explorer and SQL editor → Alt+Insert' };
const picker = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"]');
const timeout = 12000;

function seedDatabaseGenerate(project) {
  fs.writeFileSync(path.join(project, filename), opening + '\n', { flag: 'wx' });
}

function item(page, label) {
  return picker(page).getByText(label, { exact: true }).first();
}

async function choose(page, shortcut, title, label) {
  await page.keyboard.press(shortcut);
  await item(page, title).waitFor({ timeout });
  await item(page, label).click({ timeout });
}

async function exerciseDatabaseGenerate(page, step, project, schema) {
  await openSqlFixture(page, filename);
  await placeCursor(page, opening, opening.indexOf('people') + 1);
  await choose(page, 'Alt+F1', 'Select In', 'Database Explorer');
  const tree = page.locator('[id="workbench.parts.sidebar"] .monaco-list-row.focused:visible');
  await tree.getByText('people', { exact: true }).first().waitFor({ timeout });
  await page.keyboard.press('Alt+Insert');
  await item(page, 'Generate').waitFor({ timeout });
  for (const available of ['Columns, Indexes and Keys', 'Query Console', 'Data Source', 'JDBC Driver', 'SQL Query File']) {
    await item(page, available).waitFor({ timeout });
  }
  await item(page, 'Trigger SQL Draft').click({ timeout });
  const tick = String.fromCharCode(96);
  const line = text => editor(page).locator('.monaco-editor .view-lines .view-line:visible').filter({ hasText: text }).first();
  await line('CREATE TRIGGER ' + tick + schema + tick + '.' + tick + 'new_trigger' + tick).waitFor({ timeout });
  await line('BEFORE INSERT ON ' + tick + schema + tick + '.' + tick + 'people' + tick).waitFor({ timeout });

  await openSqlFixture(page, filename);
  await choose(page, 'Alt+Insert', 'Generate', 'Event SQL Draft');
  await line('ON SCHEDULE EVERY 1 DAY').waitFor({ timeout });
  await line('DO SET @event_marker = 1;').waitFor({ timeout });
  await openSqlFixture(page, filename);
  await choose(page, 'Alt+Insert', 'Generate', 'SQL Query File');
  await item(page, 'New SQL Query File').waitFor({ timeout });
  await picker(page).locator('input').first().fill('generated-query-017.sql');
  await page.keyboard.press('Enter');
  await editor(page).getByRole('tab', { name: /generated-query-017\.sql/u, selected: true }).first().waitFor({ timeout });
  assert.equal(fs.readFileSync(path.join(project, 'generated-query-017.sql'), 'utf8'), '');
  assert.equal(fs.readFileSync(path.join(project, filename), 'utf8'), opening + '\n');
  step(proofLabels.D009, 'Displayed source, console and driver actions from a live table, generated a table-qualified trigger and a disabled event draft, then created a SQL file without editing the original query.');
}

module.exports = { seedDatabaseGenerate, exerciseDatabaseGenerate, proofLabels };
