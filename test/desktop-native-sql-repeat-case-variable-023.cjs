'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-repeat-case-variable-023.sql';
const expression = '(amount * 1.25)';
const lines = ['DELIMITER //', 'CREATE FUNCTION rb_case_variable_023(steps INT, selector INT, base DECIMAL(9,2))',
  'RETURNS DECIMAL(22,4) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE total DECIMAL(17,4) DEFAULT 0;',
  '  DECLARE idx INT DEFAULT 0;', '  bounded: REPEAT', '    SET idx = idx + 1;', '    CASE selector',
  '      WHEN 1 THEN', '        BEGIN', '          DECLARE amount DECIMAL(9,2) DEFAULT base;',
  '          SET amount = amount + idx * 0.25;', '          SET total = total + ' + expression + ';',
  '        END;', '      ELSE', '        SET total = total - 1;', '    END CASE;',
  '  UNTIL steps IS NULL OR idx >= steps END REPEAT bounded;', '  RETURN total;', 'END//', 'DELIMITER ;'];
const proofLabel = 'Database REPEAT and CASE variable → Ctrl+Alt+V';

function seedSqlRepeatCaseVariable(project) {
  fs.writeFileSync(path.join(project, file), lines.join('\n') + '\n', { flag: 'wx' });
}

async function exerciseSqlRepeatCaseVariable(page, step) {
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
  await picker.locator('input').first().fill('held_case');
  await page.keyboard.press('Enter');
  await page.waitForFunction(expected => {
    const source = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ').trim()).join('\n');
    return expected.every(part => source.includes(part));
  }, [
    'CASE selector\nWHEN 1 THEN\nBEGIN\nDECLARE `held_case` DECIMAL(12,4);\nDECLARE amount DECIMAL(9,2) DEFAULT base;',
    'SET amount = amount + idx * 0.25;\nSET `held_case` = ' + expression + ';\nSET total = total + `held_case`;',
    'END;\nELSE\nSET total = total - 1;\nEND CASE;\nUNTIL steps IS NULL OR idx >= steps END REPEAT bounded;'
  ], { timeout: 10000 });
  step(proofLabel, 'Kept the exact typed expression in the selected CASE arm and inside the REPEAT body.');
}

module.exports = { seedSqlRepeatCaseVariable, exerciseSqlRepeatCaseVariable, proofLabel };
