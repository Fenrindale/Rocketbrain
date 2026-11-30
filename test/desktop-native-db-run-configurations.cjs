'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { placeCursor, openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const fileName = 'db-run-configurations.sql';
const first = 'SELECT 433143 AS context_run_probe;';
const second = 'SELECT 488144 AS named_run_probe;';
const configurationName = 'Owned SQL Run Configuration';
const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedDatabaseRunConfigurations(project) {
  fs.writeFileSync(path.join(project, fileName), [first, second, ''].join('\n'), { flag: 'wx' });
}

async function pick(page, title, label) {
  const dialog = picker(page);
  await dialog.locator('.quick-input-title').filter({ hasText: new RegExp('^' + title + '$') }).waitFor({ timeout: 10000 });
  const row = label ? dialog.getByText(label, { exact: true }).first() : dialog.locator('.quick-input-list .monaco-list-row:visible').first();
  await row.click({ timeout: 10000 });
}

async function openRunPicker(page) {
  const dialog = picker(page).locator('.quick-input-title').filter({ hasText: /^Run$/ });
  await page.keyboard.press('Alt+Shift+F10');
  if (await dialog.waitFor({ timeout: 4000 }).then(() => true, () => false)) return;
  // The retained statement result can be visible just before its execution command finishes.
  await focusSource(page, second);
  await page.keyboard.press('Alt+Shift+F10');
  await dialog.waitFor({ timeout: 10000 });
}

async function focusSource(page, line) {
  const tab = editor(page).getByRole('tab', { name: /\bdb-run-configurations\.sql\b/ }).first();
  if (!await tab.isVisible()) await openSqlFixture(page, fileName);
  await tab.click({ timeout: 10000 });
  await placeCursor(page, line, 'SELECT '.length);
}

async function capturedRun(page, caption, marker) {
  const deadline = Date.now() + 16000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      const select = frame.locator('#script-result-selection:visible');
      const row = select.locator('option').filter({ hasText: caption });
      if (await row.count() !== 1) continue;
      const value = await row.getAttribute('value');
      await select.selectOption(value, { timeout: 10000 });
      await frame.locator('#open-script-statement').click({ timeout: 10000 });
      await frame.locator('#grid').getByText(marker, { exact: true }).first().waitFor({ timeout: 12000 });
      return;
    }
    await delay(100);
  }
  throw Error('The installed app did not show a captured SQL result for ' + caption + '.');
}

async function exerciseDatabaseRunConfigurations(page, step) {
  await focusSource(page, first);
  await page.keyboard.press('Shift+F10');
  await capturedRun(page, 'named_run_probe', '488144');
  step('Database SQL editor → Shift+F10', 'Ran the whole contextual SQL file and opened the live second statement result.');

  await focusSource(page, second);
  await openRunPicker(page);
  await pick(page, 'Run', '0. Edit Configurations…');
  await pick(page, 'Edit Database Script Configurations', 'New Database Script Configuration');
  const dialog = picker(page);
  await dialog.locator('.quick-input-title').getByText('New Database Script Configuration', { exact: true }).waitFor({ timeout: 10000 });
  await dialog.locator('input').first().focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(configurationName);
  await page.keyboard.press('Enter');
  await pick(page, 'Target Data Source / Schema');
  await pick(page, 'Script Files', 'Use Current SQL File');
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });

  await focusSource(page, second);
  await openRunPicker(page);
  await pick(page, 'Run', configurationName);
  await capturedRun(page, 'context_run_probe', '433143');
  step('Database SQL editor → Alt+Shift+F10', 'Created and selected the persisted Database Script configuration and opened its live result.');
}

module.exports = { seedDatabaseRunConfigurations, exerciseDatabaseRunConfigurations, pick, capturedRun };
