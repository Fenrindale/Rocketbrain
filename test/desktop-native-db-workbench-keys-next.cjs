'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const fileName = 'db-workbench-keymap.sql';
const column = 'value_text';
const navigationLine = 'SELECT rbwb.value_text AS d007_probe FROM transaction_probe AS rbwb;';
const marker = '145093';
const savedQueryName = 'Database Workbench Keymap Witness';
const queryLine = `SELECT ${marker} AS run_anything_probe;`;
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const fileTab = page => editor(page).getByRole('tab', { name: /\bdb-workbench-keymap\.sql\b/ }).first();

function seedDbWorkbenchKeys(project) {
  fs.writeFileSync(path.join(project, fileName), navigationLine + '\n' + queryLine + '\n', { flag: 'wx' });
}

async function openFile(page) {
  const open = fileTab(page);
  if (await open.isVisible()) {
    await open.click({ timeout: 10000 });
    return;
  }
  const inFiles = page.locator('[id="workbench.parts.auxiliarybar"]').getByText(fileName, { exact: true }).first();
  if (await inFiles.isVisible()) {
    await inFiles.dblclick({ timeout: 10000 });
    await editor(page).getByRole('tab', { selected: true, name: /\bdb-workbench-keymap\.sql\b/ }).first()
      .waitFor({ timeout: 10000 });
    return;
  }
  const activeLine = lines(page).first();
  if (await activeLine.isVisible()) await activeLine.click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(fileName);
  await picker(page).getByText(fileName, { exact: true }).first().click({ timeout: 10000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await editor(page).getByRole('tab', { selected: true, name: /\bdb-workbench-keymap\.sql\b/ }).first()
    .waitFor({ timeout: 10000 });
}

async function choose(page, title, label) {
  await picker(page).getByText(title, { exact: true }).first().waitFor({ timeout: 10000 });
  await picker(page).getByText(label, { exact: true }).first().click({ timeout: 10000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
}

async function saveWitness(page) {
  await placeCursor(page, queryLine, 'SELECT '.length);
  await page.keyboard.press('Control+Shift+a');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText('Save SQL Query');
  await picker(page).getByText(/\bSave SQL Query$/).first().click({ timeout: 10000 });
  const save = picker(page).locator('input').first();
  await picker(page).locator('.quick-input-title').filter({ hasText: /^Save SQL Query$/ }).waitFor({ timeout: 10000 });
  await save.focus();
  await page.keyboard.insertText(savedQueryName);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
}

async function verifyMarker(page) {
  const deadline = Date.now() + 16000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      if (await frame.locator('#grid').getByText(marker, { exact: true }).first().isVisible().catch(() => false)) return;
    }
    await delay(100);
  }
  throw Error('The live query result did not display the saved SQL marker.');
}

async function exerciseDbWorkbenchKeys(page, step, { saveQuery = saveWitness } = {}) {
  await openFile(page);
  await placeCursor(page, navigationLine, 'SELECT rbwb.'.length);
  await page.keyboard.press('Alt+F1');
  await choose(page, 'Select In', 'Files View');
  await page.locator('[id="workbench.parts.auxiliarybar"] .monaco-list-row.focused:visible')
    .getByText(fileName, { exact: true }).first().waitFor({ timeout: 10000 });
  await placeCursor(page, navigationLine, 'SELECT rbwb.'.length);
  await page.keyboard.press('Alt+F1');
  await choose(page, 'Select In', 'Database Explorer');
  await page.locator('[id="workbench.parts.sidebar"] .monaco-list-row.focused:visible')
    .getByText(column, { exact: true }).first().waitFor({ timeout: 10000 });
  step('Database SQL editor → Alt+F1', 'Revealed the exact current file and, separately, its resolved live column in the Database Explorer.');

  await page.keyboard.press('Alt+Insert');
  await choose(page, 'Generate', 'Columns, Indexes and Keys');
  await editor(page).getByRole('tab', { name: /^Modify transaction_probe\b/, selected: true }).first()
    .waitFor({ timeout: 15000 });
  step('Database Explorer → Alt+Insert', 'Opened the guarded table designer for the focused column’s exact live InnoDB table.');

  await openFile(page);
  await saveQuery(page);
  await placeCursor(page, queryLine, 'SELECT '.length);
  await page.keyboard.press('Control');
  await page.keyboard.press('Control');
  await choose(page, 'Run Anything', savedQueryName);
  await verifyMarker(page);
  step('Database SQL editor → Ctrl twice', 'Ran the exact named saved SQL query from Database Run Anything and observed its result on the live server.');
}

module.exports = { seedDbWorkbenchKeys, exerciseDbWorkbenchKeys, savedQueryName, queryLine };
