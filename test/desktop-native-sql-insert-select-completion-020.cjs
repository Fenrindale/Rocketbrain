'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const fixtures = [
  { name: 'insert-select-type-020.sql', qualifier: 'p', choice: 'version', excluded: 'value_text',
    lines: ['INSERT INTO transaction_probe (version)', 'SELECT p.v FROM transaction_probe p;'] },
  { name: 'insert-select-cte-type-020.sql', qualifier: 's', choice: 'value_text', excluded: 'version',
    lines: ['INSERT INTO transaction_probe (value_text)', 'WITH incoming AS (SELECT value_text,version FROM transaction_probe)',
      'SELECT s.v FROM incoming s;'] }
];
const proofLabel = 'Database INSERT SELECT projection → Ctrl+Shift+Space';

function seedSqlInsertSelectCompletion(project) {
  for (const { name, lines } of fixtures) fs.writeFileSync(path.join(project, name), lines.join('\n') + '\n', { flag: 'wx' });
}

async function exerciseSqlInsertSelectCompletion(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  for (const { name, lines, qualifier, choice, excluded } of fixtures) {
    await openSqlFixture(page, name);
    const column = lines.at(-1).indexOf(qualifier + '.v') + 4;
    await page.keyboard.press('Control+g');
    await picker.locator('input').first().waitFor({ timeout: 10000 });
    await page.keyboard.insertText(String(lines.length) + ':' + column);
    await page.keyboard.press('Enter');
    await picker.waitFor({ state: 'hidden', timeout: 10000 });
    await page.keyboard.press('Control+Shift+Space');
    await picker.getByText('SQL Type-Matching Completion', { exact: true }).waitFor({ timeout: 10000 });
    await picker.getByText(choice, { exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await picker.getByText(excluded, { exact: true }).count(), 0);
    await picker.getByText(choice, { exact: true }).click({ timeout: 10000 });
    const expected = 'SELECT ' + qualifier + '.`' + choice + '` FROM ';
    await page.waitForFunction(text => [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(text)),
    expected, { timeout: 10000 });
  }
  step(proofLabel, 'Selected the matching int and VARCHAR source columns for two different destinations, including a CTE-backed projection.');
}

module.exports = { seedSqlInsertSelectCompletion, exerciseSqlInsertSelectCompletion, proofLabel };
