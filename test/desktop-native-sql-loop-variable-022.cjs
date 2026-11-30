'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-loop-variable-022.sql';
const expression = '(amount * 1.25)';
const lines = ['DELIMITER //', 'CREATE FUNCTION rb_loop_var_022(steps INT, base DECIMAL(9,2))',
  'RETURNS DECIMAL(22,4) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE total DECIMAL(17,4) DEFAULT 0;',
  '  DECLARE idx INT DEFAULT 0;', '  DECLARE amount DECIMAL(6,2) DEFAULT 2;', '  WHILE idx < steps DO',
  '    BEGIN', '      DECLARE amount DECIMAL(9,2) DEFAULT base;', '      SET amount = amount + idx * 0.25;',
  '      SET total = total + ' + expression + ';', '    END;', '    SET idx = idx + 1;', '  END WHILE;',
  '  RETURN total + amount;', 'END//', 'DELIMITER ;'];
const proofLabel = 'Database loop-body variable → Ctrl+Alt+V';

function seedSqlLoopVariable(project) {
  fs.writeFileSync(path.join(project, file), lines.join('\n') + '\n', { flag: 'wx' });
}

async function exerciseSqlLoopVariable(page, step) {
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
  await picker.locator('input').first().fill('held_loop');
  await page.keyboard.press('Enter');
  await page.waitForFunction(expected => {
    const source = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ').trim()).join('\n');
    return expected.every(part => source.includes(part));
  }, [
    'WHILE idx < steps DO\nBEGIN\nDECLARE `held_loop` DECIMAL(12,4);\nDECLARE amount DECIMAL(9,2) DEFAULT base;',
    'SET amount = amount + idx * 0.25;\nSET `held_loop` = ' + expression + ';\nSET total = total + `held_loop`;\nEND;'
  ], { timeout: 10000 });
  step(proofLabel, 'Kept the typed declaration in the inner BEGIN and added its assignment inside WHILE after the local write.');
}

module.exports = { seedSqlLoopVariable, exerciseSqlLoopVariable, proofLabel };
