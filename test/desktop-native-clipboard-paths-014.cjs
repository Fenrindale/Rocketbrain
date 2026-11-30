'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');
const { clipboardContainsFile } = require('./desktop-native-java-editor-proofs.cjs');

const filename = 'clipboard paths 014.sql';
const text = 'SELECT 414014 AS expected_path_fixture;';
const rootPath = project => path.join(project, filename);
const action = mode => mode + ' editor and Files → Ctrl+Shift+C';

function seedClipboardPaths(project) {
  fs.writeFileSync(rootPath(project), text + '\n', { flag: 'wx' });
}

async function awaitClipboard(expected, label) {
  const expires = Date.now() + 6500;
  do {
    if (await clipboardContainsFile(expected)) return;
    await delay(100);
  } while (Date.now() < expires);
  throw Error(label + ' did not write the exact owned file path to the Windows clipboard.');
}

async function proveHistoryText(page, expected, step, action) {
  const picker = page.locator('.quick-input-widget:visible').first();
  await placeCursor(page, text, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+v');
  try {
    await picker.locator('.quick-input-title').getByText('Paste from History', { exact: true }).waitFor({ timeout: 10000 });
    const label = expected.trim().replace(/\s+/gu, ' ').slice(0, 100);
    const phrase = [...label].map(ch => '\\^$.*+?()[]{}|'.includes(ch) ? '\\' + ch : ch).join('');
    await picker.getByText(new RegExp('^' + phrase + '$', 'iu')).first().click({ timeout: 10000 });
  } catch (error) {
    await page.keyboard.press('Escape');
    throw error;
  }
  await page.waitForFunction(value => [...document.querySelectorAll('.monaco-editor .view-line')]
    .some(line => line.textContent.replaceAll('\u00a0', ' ').toLowerCase().includes(value)), expected.toLowerCase(), { timeout: 10000 });
  await page.keyboard.press('Control+z');
  await page.locator('.monaco-editor .view-line:visible').getByText(text, { exact: true }).first().waitFor({ timeout: 10000 });
  step(action, 'Selected the exact previously recorded file path from in-app history, pasted it in the fixture and undid the edit.');
}

async function exerciseClipboardPaths(page, mode, step, project) {
  await openSqlFixture(page, filename);
  await placeCursor(page, text, 0);
  const expected = rootPath(project);
  const canUseSystemClipboard = process.env.RB_DESKTOP_SYSTEM_CLIPBOARD_AVAILABLE !== '0';
  if (canUseSystemClipboard) assert.equal(await clipboardContainsFile(expected), false, 'The test path was already on the clipboard.');
  await page.keyboard.press('Control+Shift+c');
  if (canUseSystemClipboard) {
    await awaitClipboard(expected, 'The active editor path shortcut');
    step(mode + ' editor → Ctrl+Shift+C', 'Copied the exact absolute path of the current file, including spaces, to the Windows clipboard.');
  }
  await proveHistoryText(page, expected, step, mode + ' editor → Ctrl+Shift+V (path)');
  if (!canUseSystemClipboard) {
    step(mode + ' editor → Ctrl+Shift+C (in-app history)', 'The path copied by the editor shortcut matched the path pasted from fresh in-app history.');
  }

  if (mode === 'Database') {
    await page.keyboard.press('Alt+F1');
    const picker = page.locator('.quick-input-widget:visible').first();
    await picker.getByText('Files View', { exact: true }).first().click({ timeout: 10000 });
    const row = page.locator('.explorer-folders-view:visible').getByText('pom.xml', { exact: true }).first();
    await row.click({ timeout: 10000 });
    const selected = path.join(project, 'pom.xml');
    if (canUseSystemClipboard) assert.equal(await clipboardContainsFile(selected), false);
    await page.keyboard.press('Control+Shift+c');
    if (canUseSystemClipboard) {
      await awaitClipboard(selected, 'The selected Files row path shortcut');
      step(action(mode), 'Copied the separately selected Files row instead of the previous active editor path.');
    } else {
      await openSqlFixture(page, filename);
      await proveHistoryText(page, selected, step, 'Database Files selection → Ctrl+Shift+C (in-app history)');
    }
  }
}

module.exports = { seedClipboardPaths, exerciseClipboardPaths };
