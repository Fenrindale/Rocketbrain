'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-formal-rename-022.sql';
const name = 'rb_formal_rename_022';
const qualified = 'rocketbrain_fixture.' + name;
const invocation = 'CALL ' + qualified + '(8, @answer);';
const proofLabel = 'Database rename bound IN parameter → Ctrl+F6';

function seedSqlFormalRename(project) {
  const source = ['DELIMITER //', 'CREATE PROCEDURE ' + qualified + '(IN units INT, OUT answer BIGINT)',
    'BEGIN', '  DECLARE original INT DEFAULT units;', '  SET units = units + 1;', '  SET answer = original * 100 + units;',
    'END//', 'DELIMITER ;', invocation, ''].join('\n');
  fs.writeFileSync(path.join(project, file), source, { flag: 'wx' });
}

async function exerciseSqlFormalRename(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const choose = label => picker.getByText(label, { exact: true }).first().click({ timeout: 15000 });
  await openSqlFixture(page, file);
  await placeCursor(page, name, 1);
  await page.keyboard.press('Control+F6');
  await choose('Rename IN Parameter…');
  await picker.getByText('Rename IN Parameter', { exact: true }).waitFor({ timeout: 10000 });
  await choose('units');
  await picker.getByText('Parameter Name', { exact: true }).waitFor({ timeout: 10000 });
  await picker.locator('input:visible').first().fill('requested_units');
  await page.keyboard.press('Enter');
  await page.waitForFunction(expected => {
    const source = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ')).join('\n');
    return expected.every(part => source.includes(part));
  }, ['IN `requested_units` INT', 'DECLARE original INT DEFAULT `requested_units`;',
    'SET `requested_units` = `requested_units` + 1;', 'SET answer = original * 100 + `requested_units`;', invocation],
  { timeout: 10000 });
  step(proofLabel, 'Renamed the IN declaration, its initializer read and body reads/writes while retaining the positional CALL.');
}

module.exports = { seedSqlFormalRename, exerciseSqlFormalRename, proofLabel };
