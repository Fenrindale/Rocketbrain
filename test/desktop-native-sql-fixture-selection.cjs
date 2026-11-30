'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const editor = page => page.locator('[id="workbench.parts.editor"] .monaco-editor.focused:visible').first();
const statusbar = page => page.locator('[id="workbench.parts.statusbar"]');

async function goToSqlFixturePosition(page, anchor, row, column) {
  // Opening a file from the Explorer can leave its row focused.
  await placeCursor(page, anchor, -1);
  await editor(page).waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Home');
  for (let index = 1; index < row; index++) await page.keyboard.press('ArrowDown');
  for (let index = 1; index < column; index++) await page.keyboard.press('ArrowRight');
  await statusbar(page).getByText('Ln ' + row + ', Col ' + column, { exact: true }).first().waitFor({ timeout: 10000 });
}

async function selectSqlFixtureExpression(page, sourceLines, expression) {
  const row = sourceLines.findIndex(line => line.includes(expression));
  if (row < 0) throw Error('The SQL selection is missing from the fixture.');
  const column = sourceLines[row].indexOf(expression) + 1;
  await goToSqlFixturePosition(page, sourceLines[0], row + 1, column);
  for (let index = 0; index < expression.length; index++) await page.keyboard.press('Shift+ArrowRight');
  const label = 'Ln ' + (row + 1) + ', Col ' + (column + expression.length) + ' (' + expression.length + ' selected)';
  await statusbar(page).getByText(label, { exact: true }).first().waitFor({ timeout: 10000 });
}

async function verifySavedSqlFixture(page, project, file, name, fragments) {
  await page.locator('.quick-input-widget:visible').first().waitFor({state:'hidden',timeout:15000});
  await page.locator('[id="workbench.parts.editor"] .monaco-editor .view-line:visible')
    .filter({hasText:name}).first().waitFor({timeout:15000});
  await placeCursor(page,name,-1);
  await page.keyboard.press('Control+s');
  const deadline = Date.now()+12000;
  let missing = fragments;
  while (Date.now()<deadline) {
    const source = fs.readFileSync(path.join(project,file),'utf8').split(/\r?\n/u).map(line=>line.trim()).join('\n');
    missing=fragments.filter(fragment=>!source.includes(fragment));
    if (!missing.length) return;
    await new Promise(resolve=>setTimeout(resolve,120));
  }
  assert.deepEqual(missing,[], 'The installed refactoring did not save the exact expected SQL fragment.');
}

module.exports = { goToSqlFixturePosition, selectSqlFixtureExpression, verifySavedSqlFixture };
