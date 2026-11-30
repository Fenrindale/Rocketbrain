'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const file = 'routine-nested-variable-022.sql';
const expression = '(subtotal * 1.25)';
const lines = ['DELIMITER //',
  'CREATE FUNCTION rb_branch_variable_022(selector INT, base DECIMAL(9,2), adjustment DECIMAL(9,2))',
  'RETURNS DECIMAL(22,4) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE subtotal DECIMAL(9,2) DEFAULT base;',
  '  IF selector > 0 THEN', '    SET subtotal = subtotal - 0.25;',
  '    RETURN adjustment + ' + expression + ';', '  ELSEIF selector = 0 THEN', '    RETURN adjustment;',
  '  ELSE', '    RETURN -1.0000;', '  END IF;', 'END//', 'DELIMITER ;'];
const proofLabel = 'Database nested branch variable → Ctrl+Alt+V';

function seedSqlNestedVariable(project) {
  fs.writeFileSync(path.join(project, file), lines.join('\n') + '\n', { flag: 'wx' });
}

async function exerciseSqlNestedVariable(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  await openSqlFixture(page, file);
  const row = lines.findIndex(line => line.includes(expression));
  const column = lines[row].indexOf(expression) + 1;
  await page.keyboard.press('Control+g');
  await picker.locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(String(row + 1) + ':' + column);
  await page.keyboard.press('Enter');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  for (let index = 0; index < expression.length; index++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Control+Alt+v');
  await picker.getByText('Introduce Variable', { exact: true }).waitFor({ timeout: 15000 });
  await picker.locator('input').first().fill('held_branch');
  await page.keyboard.press('Enter');
  await page.waitForFunction(expected => {
    const source = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ').trim()).join('\n');
    return expected.every(part => source.includes(part));
  }, [
    'DECLARE `held_branch` DECIMAL(12,4);\nDECLARE subtotal',
    'IF selector > 0 THEN\nSET subtotal = subtotal - 0.25;\nSET `held_branch` = ' + expression +
      ';\nRETURN adjustment + `held_branch`;\nELSEIF selector = 0 THEN\nRETURN adjustment;'
  ], { timeout: 10000 });
  step(proofLabel, 'Introduced a typed local from one selected operand and kept its assignment inside the original IF branch.');
}

module.exports = { seedSqlNestedVariable, exerciseSqlNestedVariable, proofLabel };
