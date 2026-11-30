'use strict';

const assert = require('node:assert/strict');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');
const { goToSqlFixturePosition } = require('./desktop-native-sql-fixture-selection.cjs');

const name = 'rb_profile_type_023';
const profileSchema = 'rocketbrain_related';
const proofLabel = 'Database dedicated profile SQL → Ctrl+Shift+Space';

async function seedSqlProfileTypeDatabase(connection) {
  for (const [database, type] of [['rocketbrain_fixture', 'TIME'], [profileSchema, 'DATE']]) {
    await connection.query('CREATE TABLE ' + database + '.' + name + ' (probe ' + type + ', value_day DATE, value_clock TIME)');
    await connection.query('CREATE PROCEDURE ' + database + '.' + name + '(IN wanted ' + type + ', OUT received ' + type + ') SET received = wanted');
  }
}

async function exerciseSqlProfileTypeCompletion(page, step, { openSavedConsole, profileName }) {
  await openSavedConsole(page, profileName);
  const picker = page.locator('.quick-input-widget:visible').first();
  const anchor = 'Dedicated profile: ' + profileName + ' · ' + profileSchema;
  const source = 'SELECT p.probe FROM ' + name + ' p WHERE p.probe = p.value_;';
  const call = 'CALL ' + name + '(CUR, @actual_day);';
  const quote = value => String.fromCharCode(96) + value + String.fromCharCode(96);
  const experiments = [
    { source, prefix: 'value_', expected: 'value_day', excluded: 'value_clock', replacement: quote('value_day') },
    { source: call, prefix: 'CUR', expected: 'CURRENT_DATE', excluded: 'CURRENT_TIME', replacement: 'CURRENT_DATE' }
  ];
  let previous = anchor;
  for (const experiment of experiments) {
    await placeCursor(page, previous, 0);
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(experiment.source);
    const column = experiment.source.indexOf(experiment.prefix) + experiment.prefix.length + 1;
    await goToSqlFixturePosition(page, experiment.prefix, 1, column);
    await page.keyboard.press('Control+Shift+Space');
    await picker.getByText('SQL Type-Matching Completion', { exact: true }).waitFor({ timeout: 15000 });
    const item = picker.getByText(experiment.expected, { exact: true }).first();
    await item.waitFor({ timeout: 10000 });
    assert.equal(await picker.getByText(experiment.excluded, { exact: true }).count(), 0);
    await item.click({ timeout: 10000 });
    previous = experiment.source.replace(experiment.prefix, experiment.replacement);
    await page.waitForFunction(text => [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ') === text),
    previous, { timeout: 10000 });
  }
  step(proofLabel, 'Completed the DATE column and procedure from the saved console while the active schema still declares the same objects as TIME.');
}

module.exports = { seedSqlProfileTypeDatabase, exerciseSqlProfileTypeCompletion, proofLabel, profileSchema };
