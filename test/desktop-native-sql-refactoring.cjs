'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor, openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const aliasFile = 'sql-alias-refactor.sql';
const routineFile = 'sql-routine-refactor.sql';
const parameterFile = 'sql-parameter-refactor.sql';
const aliasText = 'SELECT refactor_alias.id FROM transaction_probe AS refactor_alias;';
const valueExpression = 'units * 100 + price';
const inputExpression = '8 + 3';
const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSqlRefactorings(project) {
  const routine = (name, params, expression, args) => [
    'DELIMITER //', `CREATE PROCEDURE ${name}(${params})`, 'BEGIN', `  SET answer = ${expression};`, 'END//',
    'DELIMITER ;', `CALL ${name}(${args});`, ''
  ].join('\n');
  for (const [name, contents] of [[aliasFile, aliasText + '\n'],
    [routineFile, routine('rb_refactor_order', 'IN units INT, OUT answer BIGINT, IN price BIGINT', valueExpression, '8, @result, 15')],
    [parameterFile, routine('rb_refactor_arg', 'OUT answer BIGINT', inputExpression, '@result')]]) {
    fs.writeFileSync(path.join(project, name), contents, { flag: 'wx' });
  }
}

async function enterName(page, title, value) {
  await picker(page).getByText(title, { exact: true }).first().waitFor({ timeout: 10000 });
  const input = picker(page).locator('input').first();
  await input.fill(value);
  await page.keyboard.press('Enter');
}

async function selectAssignment(page, expression) {
  await placeCursor(page, `SET answer = ${expression};`, 1);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  for (let offset = 0; offset < expression.length; offset++) await page.keyboard.press('Shift+ArrowLeft');
}

function visibleText(page, expected) {
  return page.waitForFunction(target => [...document.querySelectorAll('.monaco-editor .view-line')]
    .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(target)), expected, { timeout: 10000 });
}

async function exerciseSqlRefactorings(page, step) {
  await openSqlFixture(page, aliasFile);
  await placeCursor(page, 'AS refactor_alias', 'AS '.length);
  await page.keyboard.press('Control+Alt+Shift+t');
  await picker(page).getByText('Refactor This', { exact: true }).first().waitFor({ timeout: 10000 });
  await picker(page).getByText('Rename…', { exact: true }).first().click({ timeout: 10000 });
  const rename = editor(page).locator('input.rename-input:visible, .rename-box input:visible').first();
  await rename.fill('selected_alias');
  await page.keyboard.press('Enter');
  await visibleText(page, 'SELECT `selected_alias`.id FROM transaction_probe AS `selected_alias`;');
  step('Database SQL editor → Ctrl+Alt+Shift+T', 'Opened Refactor This at a bound SQL alias and renamed its declaration and use.');

  await openSqlFixture(page, routineFile);
  await selectAssignment(page, valueExpression);
  await page.keyboard.press('Control+Alt+v');
  await enterName(page, 'Introduce Variable', 'held_result');
  await visibleText(page, 'SET `held_result` = units * 100 + price;');
  await visibleText(page, 'SET answer = `held_result`;');
  step('Database SQL editor → Ctrl+Alt+V', 'Introduced a BIGINT local and initialized it immediately before the original assignment.');

  await placeCursor(page, 'rb_refactor_order', 1);
  await page.keyboard.press('Control+F6');
  await picker(page).getByText('price', { exact: true }).first().click({ timeout: 10000 });
  await picker(page).getByText('Position 1', { exact: true }).first().click({ timeout: 10000 });
  await visibleText(page, 'CREATE PROCEDURE rb_refactor_order(IN price BIGINT, IN units INT, OUT answer BIGINT)');
  await visibleText(page, 'CALL rb_refactor_order(15, 8, @result);');
  step('Database SQL editor → Ctrl+F6', 'Moved the chosen declaration to its new position and moved the matching arguments, including the same OUT variable.');

  await openSqlFixture(page, parameterFile);
  await selectAssignment(page, inputExpression);
  await page.keyboard.press('Control+Alt+p');
  await enterName(page, 'Introduce Parameter', 'literal_input');
  await visibleText(page, 'OUT answer BIGINT, IN `literal_input` BIGINT');
  await visibleText(page, 'CALL rb_refactor_arg(@result, 11);');
  step('Database SQL editor → Ctrl+Alt+P', 'Introduced a typed procedure input and rewrote the exact direct CALL.');
}

module.exports = { seedSqlRefactorings, exerciseSqlRefactorings };
