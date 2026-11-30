'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'common-editor-keys-012.json';
const marker = 'rocketbrain_keymap_common_editor_token_012';
const contents = [
  '{',
  `  "navigation": "${marker}",`,
  '  "blocks": [',
  '    1,',
  '    2',
  '  ],',
  '  "end": true',
  '}',
  ''
];
const keymapRows = {
  Java: {
    Home: 'I045', End: 'I046', 'Ctrl+Home': 'I056', 'Ctrl+End': 'I057',
    'Shift+Left': 'I059', 'Shift+Right': 'I060', 'Alt+3': 'I126', 'Alt+6': 'I150'
  },
  Database: {
    Home: 'D042', End: 'D043', 'Ctrl+Shift+M': 'D044', 'Ctrl+Home': 'D053', 'Ctrl+End': 'D054',
    'Shift+Left': 'D056', 'Shift+Right': 'D057', 'Alt+3': 'D122', 'Alt+6': 'D142'
  }
};
const part = (page, name) => page.locator(`[id="workbench.parts.${name}"]`);
const picker = page => page.locator('.quick-input-widget:visible').first();
const activeTab = page => part(page, 'editor').getByRole('tab', { selected: true, name: /common-editor-keys-012\.json/ }).first();
const visible = locator => locator.first().waitFor({ state: 'visible', timeout: 10000 });

function seedCommonEditorKeys(project) {
  fs.writeFileSync(path.join(project, file), contents.join('\r\n'), { flag: 'wx' });
}

async function openFixture(page) {
  await page.keyboard.press('Control+Shift+n');
  await visible(picker(page).locator('input'));
  await page.keyboard.insertText(file);
  await picker(page).getByText(file, { exact: true }).first().click({ timeout: 10000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await visible(activeTab(page));
  await placeCursor(page, marker, 0);
}

async function position(page, line, column) {
  await visible(activeTab(page));
  await visible(part(page, 'statusbar').getByText(`Ln ${line}, Col ${column}`, { exact: true }));
}

async function gotoLine(page, line, column) {
  await page.keyboard.press('Control+g');
  const input = picker(page).locator('input').first();
  await visible(input);
  assert.match(await input.inputValue(), /^:/, 'Opened the line and column input.');
  await page.keyboard.insertText(`${line}:${column}`);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await position(page, line, column);
}

async function expectLine(page, text) {
  await page.waitForFunction(expected =>
    [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ') === expected),
  text, { timeout: 10000 });
}

async function exerciseCommonEditorKeys(page, mode, step) {
  assert.ok(keymapRows[mode], 'Select the Java or Database workspace lane.');
  const record = (area, key, result) => step(`${mode} ${area} → ${key}`, result);
  await openFixture(page);

  await gotoLine(page, 2, 11);

  await page.keyboard.press('Home');
  await position(page, 2, 3);
  await page.keyboard.press('Home');
  await position(page, 2, 1);
  record('editor', 'Home', 'Moved to the first code column of the indented line and then to column 1.');

  await page.keyboard.press('End');
  await position(page, 2, contents[1].length + 1);
  record('editor', 'End', 'Moved to the exact end of the current indented line.');

  await page.keyboard.press('Control+Home');
  await position(page, 1, 1);
  record('editor', 'Ctrl+Home', 'Moved to line 1, column 1 of the active document.');

  await page.keyboard.press('Control+End');
  await position(page, contents.length, 1);
  record('editor', 'Ctrl+End', 'Moved to the final empty line after the CRLF terminator.');

  const character = contents[1].indexOf(marker) + 4;
  for (const [direction, target] of [['Left', character - 1], ['Right', character]]) {
    await gotoLine(page, 2, character + 1);
    await page.keyboard.press('Shift+Arrow' + direction);
    await page.keyboard.insertText('Z');
    await expectLine(page, contents[1].slice(0, target) + 'Z' + contents[1].slice(target + 1));
    await page.keyboard.press('Control+z');
    await expectLine(page, contents[1]);
    record('editor', 'Shift+' + direction, 'Replaced exactly the selected character next to the caret and restored the original content.');
  }

  if (mode === 'Database') {
    const opening = contents[2].indexOf('[') + 1;
    const closing = contents[5].indexOf(']') + 1;
    await gotoLine(page, 3, opening);
    await page.keyboard.press('Control+Shift+m');
    await position(page, 6, closing);
    await page.keyboard.press('Control+Shift+m');
    await position(page, 3, opening);
    record('editor', 'Ctrl+Shift+M', 'Moved between the opening and closing square brackets and returned to the same origin.');
  }

  await page.keyboard.press('Alt+Digit3');
  const search = page.locator('.search-view:visible').first();
  const searchInput = search.getByRole('textbox', { name: /search/i }).first();
  await visible(searchInput);
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.search-view')), undefined, { timeout: 10000 });
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(marker);
  await page.keyboard.press('Enter');
  await visible(search.getByText(file, { exact: true }));
  record('tool windows', 'Alt+3', 'Focused the Search tool window and found the unique marker in the fixture file.');

  await searchInput.focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await placeCursor(page, marker, 0);
  const panel = part(page, 'panel');
  const panelWasVisible = await panel.isVisible();
  await page.keyboard.press('Alt+Digit6');
  await visible(panel.locator('.markers-panel:visible'));
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.markers-panel')), undefined, { timeout: 10000 });
  await visible(activeTab(page));
  record('tool windows', 'Alt+6', 'Opened and focused the Problems panel while the fixture stayed active.');
  if (!panelWasVisible) {
    await page.keyboard.press('Alt+Digit6');
    await panel.waitFor({ state: 'hidden', timeout: 10000 });
  }
  await placeCursor(page, marker, 0);
}

module.exports = { seedCommonEditorKeys, exerciseCommonEditorKeys, keymapRows };
