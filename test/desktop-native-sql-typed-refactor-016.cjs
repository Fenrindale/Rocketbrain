'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const signatureFile = 'typed-signature-016.sql';
const parameterFile = 'typed-parameter-016.sql';
const variableFile = 'typed-variable-016.sql';
const signature = 'rb_typed_signature_016';
const parameter = 'rb_typed_parameter_016';
const scalar = 'rb_typed_variable_016';
const textValue = "'a''b'";
const amount = '12.50';
const modes = 'IN label_text VARCHAR(20), OUT reported DECIMAL(8,2), INOUT running DECIMAL(8,2), IN spare DATE';
const picker = page => page.locator('.quick-input-widget:visible').first();
const proofLabels = {
  D166: 'Database SQL typed routine → Ctrl+F6',
  D168: 'Database SQL typed routine → Ctrl+Alt+P',
  D169: 'Database SQL typed routine → Ctrl+Alt+V'
};

function seedTypedRoutineRefactor(project) {
  const files = [
    [signatureFile, ['DELIMITER //', 'CREATE PROCEDURE ' + signature + '(' + modes + ')', 'BEGIN',
      '  SET running = running + 1.25;', '  SET reported = running + CHAR_LENGTH(label_text);', 'END//',
      'DELIMITER ;', "CALL " + signature + "('Hi', @reported, @running, '2026-06-01');", '']],
    [parameterFile, ['DELIMITER //', 'CREATE PROCEDURE ' + parameter + '(OUT answer VARCHAR(20))', 'BEGIN',
      '  SET answer = ' + textValue + ';', 'END//', 'DELIMITER ;', 'CALL ' + parameter + '(@answer);', '']],
    [variableFile, ['DELIMITER //', 'CREATE FUNCTION ' + scalar + '() RETURNS DECIMAL(8,2) DETERMINISTIC NO SQL',
      'BEGIN', '  RETURN ' + amount + ';', 'END//', 'DELIMITER ;', '']]
  ];
  for (const [name, lines] of files) fs.writeFileSync(path.join(project, name), lines.join('\n'), { flag: 'wx' });
}

async function pick(page, item) {
  await picker(page).getByText(item, { exact: true }).first().click({ timeout: 10000 });
}

async function enter(page, title, value) {
  await picker(page).getByText(title, { exact: true }).first().waitFor({ timeout: 10000 });
  await picker(page).locator('input').first().fill(value);
  await page.keyboard.press('Enter');
}

async function assertText(page, expected) {
  await page.waitForFunction(target =>
    [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')].some(line =>
      line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(target)),
  expected, { timeout: 10000 });
}

async function openSignature(page) {
  await placeCursor(page, signature, 1);
  await page.keyboard.press('Control+F6');
  await picker(page).getByText('Change Signature · ' + signature, { exact: true }).first().waitFor({ timeout: 10000 });
}

async function selectExpression(page, line, expression) {
  await placeCursor(page, line, 1);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  for (let index = 0; index < expression.length; index++) await page.keyboard.press('Shift+ArrowLeft');
}

async function exerciseTypedRoutineRefactor(page, step) {
  await openSqlFixture(page, signatureFile);
  await openSignature(page);
  await pick(page, 'running');
  await pick(page, 'Position 1');
  await assertText(page, 'INOUT running DECIMAL(8,2), IN label_text VARCHAR(20), OUT reported DECIMAL(8,2), IN spare DATE');
  await assertText(page, "CALL " + signature + "(@running, 'Hi', @reported, '2026-06-01');");

  await openSignature(page);
  await pick(page, 'Add Parameter…');
  await pick(page, 'OUT');
  await enter(page, 'Parameter Name', 'audit_output');
  await enter(page, 'Parameter Type', 'VARCHAR(16)');
  await enter(page, 'New CALL Argument', '@audit_output');
  await assertText(page, 'OUT `audit_output` VARCHAR(16)');
  await assertText(page, "CALL " + signature + "(@running, 'Hi', @reported, '2026-06-01', @audit_output);");

  await openSignature(page);
  await pick(page, 'Remove Unused Parameter…');
  await pick(page, 'spare');
  await assertText(page, 'OUT reported DECIMAL(8,2), OUT `audit_output` VARCHAR(16))');
  await assertText(page, "CALL " + signature + "(@running, 'Hi', @reported, @audit_output);");
  step(proofLabels.D166, 'Moved a typed INOUT parameter, added an OUT VARCHAR parameter, removed an unused DATE parameter, and verified each exact direct CALL rewrite.');

  await openSqlFixture(page, parameterFile);
  await selectExpression(page, 'SET answer = ' + textValue + ';', textValue);
  await page.keyboard.press('Control+Alt+p');
  await enter(page, 'Introduce Parameter', 'held_text');
  await assertText(page, 'OUT answer VARCHAR(20), IN `held_text` VARCHAR(20)');
  await assertText(page, 'CALL ' + parameter + '(@answer, ' + textValue + ');');
  step(proofLabels.D168, 'Introduced a VARCHAR parameter from the exact quoted string and updated its direct CALL.');

  await openSqlFixture(page, variableFile);
  await selectExpression(page, 'RETURN ' + amount + ';', amount);
  await page.keyboard.press('Control+Alt+v');
  await enter(page, 'Introduce Variable', 'held_amount');
  await assertText(page, 'DECLARE `held_amount` DECIMAL(8,2);');
  await assertText(page, 'SET `held_amount` = 12.50;');
  await assertText(page, 'RETURN `held_amount`;');
  step(proofLabels.D169, 'Introduced a DECIMAL local and preserved evaluation immediately before RETURN.');
}

module.exports = { seedTypedRoutineRefactor, exerciseTypedRoutineRefactor, proofLabels };
