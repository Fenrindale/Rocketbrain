'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const fixtures = [
  { name: 'sql-routine-procedure-type-021.sql', prefix: 'CUR', choice: 'CURRENT_DATE', exclude: 'CURRENT_TIME',
    source: 'CALL rb_keymap_type_input(CUR, @rb_keymap_type_out);', expected: 'CALL rb_keymap_type_input(CURRENT_DATE,' },
  { name: 'sql-routine-function-type-021.sql', prefix: 'p.v', choice: 'value_text', exclude: 'version',
    source: 'SELECT rocketbrain_fixture.rb_keymap_type_input(p.v) FROM transaction_probe p;',
    expected: 'rb_keymap_type_input(p.`value_text`)' }
];
const proofLabel = 'Database declared routine IN arguments → Ctrl+Shift+Space';

function seedSqlRoutineArgumentCompletion(project) {
  for (const { name, source } of fixtures) fs.writeFileSync(path.join(project, name), source + '\n', { flag: 'wx' });
}

async function seedSqlRoutineArgumentDatabase(configPath) {
  const directory = path.dirname(configPath);
  const marker = JSON.parse(fs.readFileSync(path.join(directory, 'owner.json'), 'utf8'));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind));
  assert.equal(marker.id, path.basename(directory));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const connection = await require('mysql2/promise').createConnection(config);
  try {
    const [[{ datadir, port }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port');
    assert.equal(Number(port), config.port);
    assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(directory, 'data')).toLowerCase());
    await connection.query('CREATE PROCEDURE rb_keymap_type_input(IN requested DATE, OUT selected_day DATE) SET selected_day = requested');
    await connection.query('CREATE FUNCTION rb_keymap_type_input(requested VARCHAR(100)) RETURNS VARCHAR(100) ' +
      'DETERMINISTIC NO SQL RETURN requested');
  } finally {
    await connection.end();
  }
}

async function exerciseSqlRoutineArgumentCompletion(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  for (const { name, source, prefix, choice, exclude, expected } of fixtures) {
    await openSqlFixture(page, name);
    const column = source.indexOf(prefix) + prefix.length + 1;
    const editor = page.locator('[id="workbench.parts.editor"]');
    await editor.locator('.view-line:visible').filter({hasText:source}).first().click({timeout:12000});
    await editor.locator('.monaco-editor.focused:visible').first().waitFor({timeout:10000});
    await page.keyboard.press('Control+Home');
    for (let offset=1;offset<column;offset++) await page.keyboard.press('ArrowRight');
    await page.locator('[id="workbench.parts.statusbar"]').getByText('Ln ' + 1 + ', Col ' + column, { exact:true })
      .first().waitFor({ timeout:10000 });
    await page.keyboard.press('Control+Shift+Space');
    await picker.getByText('SQL Type-Matching Completion', { exact: true }).waitFor({ timeout: 15000 });
    await picker.getByText(choice, { exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await picker.getByText(exclude, { exact: true }).count(), 0);
    await picker.getByText(choice, { exact: true }).click({ timeout: 10000 });
    await page.waitForFunction(text => [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(item => item.getBoundingClientRect().height > 0 && item.textContent.replaceAll('\u00a0', ' ').includes(text)),
    expected, { timeout: 10000 });
  }
  step(proofLabel, 'Used the live DATE procedure and VARCHAR function declarations to fill two different direct IN arguments.');
}

module.exports = { seedSqlRoutineArgumentCompletion, seedSqlRoutineArgumentDatabase, exerciseSqlRoutineArgumentCompletion, proofLabel };
