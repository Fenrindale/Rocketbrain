'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const routine = 'rocketbrain_fixture.rb_workspace_parameter_020';
const declaration = 'routine-parameter-020.sql';
const variable = 'routine-variable-020.sql';
const parameterExpression = '(12.50 + 2.50) * 1.25';
const variableExpression = '(subtotal * 1.25) + adjustment';
const callerFiles = [
  ['routine-parameter-first-020.sql', '0.25', '@first'],
  ['routine-parameter-second-020.sql', '-1.25', '@second']
];
const sourceFiles = {
  [declaration]: ['DELIMITER //', `CREATE PROCEDURE ${routine}(IN premium DECIMAL(12,2), OUT answer DECIMAL(12,2))`,
    'BEGIN', '  SET answer = ' + parameterExpression + ';', '  SET answer = answer + premium;', 'END//', 'DELIMITER ;'],
  [variable]: ['DELIMITER //', 'CREATE FUNCTION rb_computed_variable_020(base DECIMAL(12,2), adjustment DECIMAL(12,2))',
    'RETURNS DECIMAL(12,2) DETERMINISTIC NO SQL', 'BEGIN', '  DECLARE subtotal DECIMAL(12,2) DEFAULT base;',
    '  SET subtotal = subtotal + 0.25;', '  RETURN ' + variableExpression + ';', 'END//', 'DELIMITER ;'],
  ...Object.fromEntries(callerFiles.map(([file, value, output]) => [file, [`CALL ${routine}(${value}, ${output});`]]))
};
const proofLabels = {
  D168: 'Database computed workspace parameter → Ctrl+Alt+P',
  D169: 'Database computed DECIMAL variable → Ctrl+Alt+V'
};

function seedSqlRoutineExtraction020(project) {
  for (const [name, lines] of Object.entries(sourceFiles)) fs.writeFileSync(path.join(project, name), lines.join('\n') + '\n', { flag: 'wx' });
}

async function exerciseSqlRoutineExtraction020(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const choose = label => picker.getByText(label, { exact: true }).first().click({ timeout: 15000 });
  async function visible(expected) {
    await page.waitForFunction(expected => {
      const lines = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
        .filter(line => line.getBoundingClientRect().height > 0)
        .map(line => line.textContent.replaceAll('\u00a0', ' ').trim());
      const match = lines.findIndex(line => line.includes(expected[0]));
      return match >= 0 && expected.every((item, index) => lines[match + index]?.includes(item));
    }, expected, { timeout: 10000 });
  }
  async function select(file, expression) {
    await openSqlFixture(page, file);
    const row = sourceFiles[file].findIndex(line => line.includes(expression));
    const column = sourceFiles[file][row].indexOf(expression) + 1;
    await placeCursor(page, expression, -1);
    await page.locator('[id="workbench.parts.statusbar"]').getByText('Ln ' + (row + 1) + ', Col ' + column, { exact: true })
      .first().waitFor({ timeout: 10000 });
    for (let index = 0; index < expression.length; index++) await page.keyboard.press('Shift+ArrowRight');
  }
  async function name(title, value) {
    await picker.getByText(title, { exact: true }).first().waitFor({ timeout: 15000 });
    await picker.locator('input').first().fill(value);
    await page.keyboard.press('Enter');
  }

  await select(declaration, parameterExpression);
  await page.keyboard.press('Control+Alt+p');
  await name('Introduce Parameter', 'held_decimal');
  await picker.getByText('Review Parameter · ' + routine, { exact: true }).waitFor({ timeout: 10000 });
  for (const [file, value, output] of callerFiles) {
    await choose(file);
    await visible([`CALL ${routine}(${value}, ${output}, 18.75);`]);
  }
  await choose('Apply Source Changes');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await openSqlFixture(page, declaration);
  await visible(['IN `held_decimal` DECIMAL(12,2)']);
  await visible(['SET answer = `held_decimal`;']);
  for (const [file, value, output] of callerFiles) {
    await openSqlFixture(page, file);
    await visible([`CALL ${routine}(${value}, ${output}, 18.75);`]);
  }
  step(proofLabels.D168, 'Introduced the exact DECIMAL result as a parameter and verified both reviewed caller edits.');

  await select(variable, variableExpression);
  await page.keyboard.press('Control+Alt+v');
  await name('Introduce Variable', 'held_result');
  await visible(['DECLARE `held_result` DECIMAL(12,2);']);
  const text = page.locator('[id="workbench.parts.editor"] .monaco-editor.focused .view-line:visible');
  const row = expression => text.filter({ hasText: expression }).first();
  const order = [row(/SET\s+subtotal\s*=\s*subtotal\s*\+\s*0[.]25;/u),
    row(/SET\s+`held_result`\s*=\s*\(subtotal\s*\*\s*1[.]25\)\s*\+\s*adjustment;/u),
    row(/RETURN\s+`held_result`;/u)];
  for (const line of order) await line.waitFor({ timeout: 10000 });
  const positions = await Promise.all(order.map(line => line.boundingBox()));
  assert.ok(positions.every(Boolean) && positions[0].y < positions[1].y && positions[1].y < positions[2].y);
  step(proofLabels.D169, 'Used the declared DECIMAL type and kept the computed expression immediately before its original RETURN.');
}

module.exports = { seedSqlRoutineExtraction020, exerciseSqlRoutineExtraction020, proofLabels };
