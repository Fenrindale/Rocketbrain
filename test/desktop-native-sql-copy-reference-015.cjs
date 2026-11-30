'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const table = 'rb_copy_witness_015';
const column = 'rb_reference_value';
const otherColumn = 'rb_reference_revision';
const sourceFile = 'sql-copy-reference-source-015.sql';
const targetFile = 'sql-copy-reference-paste-015.sql';
const query = 'SELECT w.' + column + ' FROM ' + table + ' w;';
const tableQuery = 'SELECT * FROM ' + table + ';';
const fallback = 'rb_copy_reference_fallback';
const pasteMarker = 'rb_reference_paste_target';
const timeout = 10000;
const proofLabels = { D023: 'Database editor and tool windows → Ctrl+Alt+Shift+C' };
const picker = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const quote = (...values) => values.map(value => String.fromCharCode(96) + value + String.fromCharCode(96)).join('.');

function seedSqlCopyReferenceFixture(project) {
  fs.writeFileSync(path.join(project, sourceFile), [query, '-- ' + fallback, tableQuery, ''].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(project, targetFile), '-- ' + pasteMarker + '\n', { flag: 'wx' });
}

async function seedSqlCopyReferenceDatabase(connection) {
  await connection.query('CREATE TABLE rb_copy_witness_015 (rb_reference_value VARCHAR(30), rb_reference_revision INT)');
}

async function visibleHistoryEntry(page, expected) {
  const entry = picker(page).getByText(expected, { exact: true }).first();
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.keyboard.press('Control+Shift+v');
    try { await entry.waitFor({ timeout: 1600 }); return entry; }
    catch (error) {
      if (error.name !== 'TimeoutError' || attempt === 3) throw error;
      await page.keyboard.press('Escape');
      await picker(page).waitFor({ state: 'hidden', timeout });
      await delay(120);
    }
  }
}

async function pasteHistoryProof(page, expected) {
  await visibleHistoryEntry(page, expected);
  await page.keyboard.press('Escape');
  await picker(page).waitFor({ state: 'hidden', timeout });
  await openSqlFixture(page, targetFile);
  await placeCursor(page, pasteMarker, 0);
  await page.keyboard.press('End');
  await (await visibleHistoryEntry(page, expected)).click({ timeout });
  await picker(page).waitFor({ state: 'hidden', timeout });
  await lines(page).filter({ hasText: '-- ' + pasteMarker + expected }).first().waitFor({ timeout });
  await page.keyboard.press('Control+z');
  await page.waitForFunction(marker => Array.from(document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor.focused .view-line'))
    .some(line => line.textContent.replaceAll('\u00a0', ' ') === '-- ' + marker), pasteMarker, { timeout });
}

async function chooseDestination(page, label, part, row) {
  await page.keyboard.press('Alt+F1');
  await picker(page).getByText('Select In', { exact: true }).waitFor({ timeout });
  await picker(page).getByText(label, { exact: true }).click({ timeout });
  await page.locator('[id="workbench.parts.' + part + '"] .monaco-list-row.focused:visible')
    .getByText(row, { exact: true }).first().waitFor({ timeout });
}

async function exerciseSqlCopyReference(page, step, schema) {
  await openSqlFixture(page, sourceFile);
  await placeCursor(page, column, 1);
  await page.keyboard.press('Control+Alt+Shift+c');
  await pasteHistoryProof(page, quote(schema, table, column));
  step('Bound SQL column → Ctrl+Alt+Shift+C', 'Copied the live qualified column and pasted it into the check file through the app history.');

  await openSqlFixture(page, sourceFile);
  await placeCursor(page, fallback, 1);
  await page.keyboard.press('Control+Alt+Shift+c');
  await pasteHistoryProof(page, sourceFile + ':2');
  step('Unresolved SQL location → Ctrl+Alt+Shift+C', 'Copied and pasted the precise relative file and source line as the fallback reference.');

  await openSqlFixture(page, sourceFile);
  await placeCursor(page, tableQuery, 0);
  await chooseDestination(page, 'Files View', 'auxiliarybar', sourceFile);
  await page.keyboard.press('Control+Alt+Shift+c');
  await delay(180);
  await placeCursor(page, tableQuery, 0);
  await pasteHistoryProof(page, sourceFile + ':3');
  step('Database Files selection → Ctrl+Alt+Shift+C', 'Copied the focused file with its exact in-editor line and pasted the text through the app history.');

  await openSqlFixture(page, sourceFile);
  await placeCursor(page, tableQuery, 'SELECT * FROM '.length);
  await chooseDestination(page, 'Database Explorer', 'sidebar', table);
  await page.keyboard.press('Control+Alt+Shift+c');
  await delay(180);
  await placeCursor(page, tableQuery, 'SELECT * FROM '.length);
  await pasteHistoryProof(page, quote(schema, table));
  step('Database object → Ctrl+Alt+Shift+C', 'Copied the focused database object identifier and pasted its fully qualified text.');

  await openSqlFixture(page, sourceFile);
  await placeCursor(page, tableQuery, 'SELECT * FROM '.length);
  await page.keyboard.press('Control+b');
  await editor(page).getByRole('tab', { name: /rb_copy_witness_015\.table\.sql/, selected: true }).first().waitFor({ timeout });
  await placeCursor(page, quote(otherColumn), 1);
  await page.keyboard.press('Control+Alt+Shift+c');
  await pasteHistoryProof(page, quote(schema, table, otherColumn));
  step(proofLabels.D023, 'Copied the bound live SQL column, ordinary source line, focused file and database object, and retained DDL declaration. Paste from History inserted each exact reference.');
}

module.exports = { seedSqlCopyReferenceFixture, seedSqlCopyReferenceDatabase, exerciseSqlCopyReference, proofLabels };
