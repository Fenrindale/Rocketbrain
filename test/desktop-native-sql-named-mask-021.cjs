'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const folder = 'keymap-named-inspections';
const wanted = 'included-width.sql';
const excluded = 'excluded-width.sql';
const proofLabels = { D141: 'Database masked VALUES cardinality inspection → Ctrl+Alt+Shift+I' };

function seedSqlNamedMaskInspection(project) {
  for (const child of ['migrations', 'examples']) {
    fs.mkdirSync(path.join(project, folder, child), { recursive: true });
  }
  const source = id => 'INSERT INTO transaction_probe (id, value_text) VALUES\n' +
    '  (' + id + ');\n';
  fs.writeFileSync(path.join(project, folder, 'migrations', wanted), source(94031), { flag: 'wx' });
  fs.writeFileSync(path.join(project, folder, 'examples', excluded), source(94032), { flag: 'wx' });
}

async function exerciseSqlNamedMaskInspection(page, step, project) {
  await openSqlFixture(page, 'essential-keys.sql');
  const editor = page.locator('[id="workbench.parts.editor"]');
  await editor.locator('.monaco-editor .view-line:visible').first().click({ timeout: 10000 });
  assert.equal(await editor.getByRole('tab', { name: wanted }).count(), 0);
  assert.equal(await editor.getByRole('tab', { name: excluded }).count(), 0);
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Alt+Shift+i');
  await picker.getByText('Run SQL Inspection by Name', { exact: true }).waitFor({ timeout: 25000 });
  await picker.locator('input:visible').fill('VALUES clause cardinality');
  await picker.getByText('VALUES clause cardinality', { exact: true }).click();
  await picker.getByText('SQL Inspection Scope', { exact: true }).waitFor();
  await picker.getByText('Workspace Folder with File Masks · ' + path.basename(project), { exact: true }).click();
  await picker.getByText('SQL Inspection File Masks', { exact: true }).waitFor();
  await picker.locator('input:visible').fill(folder + '/migrations/**/*.sql');
  await page.keyboard.press('Enter');
  await picker.getByText('VALUES clause cardinality · 1 findings in 1 SQL files', { exact: true }).waitFor({ timeout: 25000 });
  assert.equal(await picker.getByText(excluded + ':2', { exact: false }).count(), 0);
  await picker.getByText(folder + '/migrations/' + wanted + ':2', { exact: true }).click();
  await editor.getByRole('tab', { name: wanted, selected: true }).waitFor({ timeout: 10000 });
  await editor.locator('.view-line:visible').filter({ hasText: '(94031);' }).first().waitFor({ timeout: 10000 });
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/^Ln 2, Col \d+ \(7 selected\)$/).first().waitFor({ timeout: 10000 });
  step(proofLabels.D141, 'Opened the exact invalid VALUES tuple in an unopened folder matching the workspace-relative file mask.');
}

module.exports = { seedSqlNamedMaskInspection, exerciseSqlNamedMaskInspection, proofLabels };
