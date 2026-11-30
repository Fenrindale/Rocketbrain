'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const lines = [
  'INSERT INTO transaction_probe (value_text, version)',
  'WITH incoming AS (SELECT value_text, version FROM transaction_probe)',
  'SELECT a.value_text, a.version FROM incoming a',
  'UNION ALL',
  'SELECT b.value_text, b.version FROM incoming b;'
];
const examples = [
  { name: 'insert-union-first-type-021.sql', line: 3, fragment: 'a.v', choice: 'value_text', excluded: 'version',
    text: 'SELECT a.v, a.version FROM incoming a', expected: 'SELECT a.`value_text`, a.version' },
  { name: 'insert-union-last-type-021.sql', line: 5, fragment: 'b.v FROM', choice: 'version', excluded: 'value_text',
    text: 'SELECT b.value_text, b.v FROM incoming b;', expected: 'SELECT b.value_text, b.`version` FROM' }
];
const proofLabel = 'Database INSERT SELECT UNION projections → Ctrl+Shift+Space';

function seedSqlInsertUnionCompletion(project) {
  for (const { name, line, text } of examples) {
    fs.writeFileSync(path.join(project, name), lines.with(line - 1, text).join('\n') + '\n', { flag: 'wx' });
  }
}

async function exerciseSqlInsertUnionCompletion(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  for (const { name, line, fragment, choice, excluded, text, expected } of examples) {
    await openSqlFixture(page, name);
    const column = text.indexOf(fragment) + 4;
    assert.ok(column >= 4);
    await page.keyboard.press('Control+g');
    await picker.locator('input').first().waitFor({ timeout: 10000 });
    await page.keyboard.insertText(line + ':' + column);
    await page.keyboard.press('Enter');
    await picker.waitFor({ state: 'hidden', timeout: 10000 });
    await page.keyboard.press('Control+Shift+Space');
    await picker.getByText('SQL Type-Matching Completion', { exact: true }).waitFor({ timeout: 10000 });
    await picker.getByText(choice, { exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await picker.getByText(excluded, { exact: true }).count(), 0);
    await picker.getByText(choice, { exact: true }).click({ timeout: 10000 });
    await page.waitForFunction(text => [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(item => item.getBoundingClientRect().height > 0 && item.textContent.replaceAll('\u00a0', ' ').includes(text)),
    expected, { timeout: 10000 });
  }
  step(proofLabel, 'Completed VARCHAR in the first SELECT and INT in the second SELECT through the CTE and UNION ALL.');
}

module.exports = { seedSqlInsertUnionCompletion, exerciseSqlInsertUnionCompletion, proofLabel };
