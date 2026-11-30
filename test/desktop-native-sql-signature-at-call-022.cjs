'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const name = 'rb_signature_at_call_022';
const qualified = 'rocketbrain_fixture.' + name;
const procedure = 'signature-at-call-procedure-022.sql';
const fn = 'signature-at-call-function-022.sql';
const direct = 'signature-at-call-direct-022.sql';
const query = 'signature-at-call-select-022.sql';
const sourceFunction = 'SELECT COALESCE(' + qualified + '(6, 12), 0) AS total;';
const sourceCall = 'CALL ' + qualified + '(8, @answer, 15);';
const proofLabel = 'Database procedure and function call signature → Ctrl+F6';

function seedSqlSignatureAtCall(project) {
  const files = {
    [procedure]: ['DELIMITER //', 'CREATE PROCEDURE ' + qualified + '(IN units INT, OUT answer BIGINT, IN price BIGINT)',
      'BEGIN', '  SET answer = units * 100 + price;', 'END//', 'DELIMITER ;'].join('\n'),
    [fn]: 'CREATE FUNCTION ' + qualified + '(units INT, price BIGINT) RETURNS BIGINT DETERMINISTIC NO SQL\nRETURN units * 100 + price;',
    [direct]: sourceCall,
    [query]: sourceFunction
  };
  for (const [file, source] of Object.entries(files)) fs.writeFileSync(path.join(project, file), source + '\n', { flag: 'wx' });
}

async function exerciseSqlSignatureAtCall(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const choose = label => picker.getByText(label, { exact: true }).first().click({ timeout: 15000 });
  const visible = text => page.waitForFunction(expected =>
    [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(expected)),
  text, { timeout: 10000 });
  const changedFunction = qualified + '(12, 6)';
  const changedCall = qualified + '(15, 8, @answer)';
  for (const fixture of [
    { caller: query, declaration: fn, expected: changedFunction, paramOrder: '(price BIGINT, units INT)' },
    { caller: direct, declaration: procedure, expected: changedCall, paramOrder: '(IN price BIGINT, IN units INT, OUT answer BIGINT)' }
  ]) {
    await openSqlFixture(page, fixture.caller);
    await placeCursor(page, name, 1);
    await page.keyboard.press('Control+F6');
    await choose('price');
    await choose('Position 1');
    await picker.getByText('Review Signature · ' + qualified, { exact: true }).waitFor({ timeout: 10000 });
    await choose(fixture.declaration);
    await visible(qualified + fixture.paramOrder);
    await choose(fixture.caller);
    await visible(fixture.expected);
    await choose('Apply Source Changes');
    await picker.waitFor({ state: 'hidden', timeout: 10000 });
    await openSqlFixture(page, fixture.caller);
    await visible(fixture.expected);
    if (fixture.caller === query) {
      await openSqlFixture(page, direct);
      await visible(sourceCall);
    }
  }
  await openSqlFixture(page, query);
  await visible(changedFunction);
  step(proofLabel, 'Started from a qualified function expression and a same-named procedure CALL, and reviewed each distinct declaration and caller edit.');
}

module.exports = { seedSqlSignatureAtCall, exerciseSqlSignatureAtCall, proofLabel };
