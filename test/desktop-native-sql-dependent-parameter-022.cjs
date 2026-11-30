'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const routine = 'rocketbrain_fixture.rb_dependent_input_022';
const declaration = 'routine-dependent-parameter-022.sql';
const expression = '(units * rate) + adjustment + rate';
const lines = ['DELIMITER //', 'CREATE PROCEDURE ' + routine + '(IN units INT, IN rate DECIMAL(10,4),',
  'IN adjustment DECIMAL(10,4), OUT answer DECIMAL(25,4))', 'BEGIN', '  SET answer = ' + expression + ';', 'END//', 'DELIMITER ;'];
const callers = [
  { file: 'routine-dependent-first-022.sql', args: '2, 1.25, .75, @first_cost', value: '4.5' },
  { file: 'routine-dependent-second-022.sql', args: '-3, 1.20, -0.05, @second_cost', value: '-2.45' }
];
const proofLabel = 'Database caller-specific SQL parameter → Ctrl+Alt+P';

function seedSqlDependentParameter(project) {
  fs.writeFileSync(path.join(project, declaration), lines.join('\n') + '\n', { flag: 'wx' });
  for (const { file, args } of callers) fs.writeFileSync(path.join(project, file), 'CALL ' + routine + '(' + args + ');\n', { flag: 'wx' });
}

async function exerciseSqlDependentParameter(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const choose = label => picker.getByText(label, { exact: true }).first().click({ timeout: 15000 });
  const visible = text => page.waitForFunction(expected =>
    [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(expected)),
  text, { timeout: 10000 });
  await openSqlFixture(page, declaration);
  const row = lines.findIndex(line => line.includes(expression));
  await page.keyboard.press('Control+g');
  await picker.locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText((row + 1) + ':' + (lines[row].indexOf(expression) + 1));
  await page.keyboard.press('Enter');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  for (let index = 0; index < expression.length; index++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Control+Alt+p');
  await picker.getByText('Introduce Parameter', { exact: true }).waitFor({ timeout: 15000 });
  await picker.locator('input').first().fill('held_cost');
  await page.keyboard.press('Enter');
  await picker.getByText('Review Parameter · ' + routine, { exact: true }).waitFor({ timeout: 10000 });
  for (const { file, args, value } of callers) {
    await choose(file);
    await visible('CALL ' + routine + '(' + args + ', ' + value + ');');
  }
  await choose('Apply Source Changes');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await openSqlFixture(page, declaration);
  await visible('IN `held_cost` DECIMAL(25,4)');
  await visible('SET answer = `held_cost`;');
  step(proofLabel, 'Reduced the selected input-dependent expression to its own typed value at each reviewed caller.');
}

module.exports = { seedSqlDependentParameter, exerciseSqlDependentParameter, proofLabel };
