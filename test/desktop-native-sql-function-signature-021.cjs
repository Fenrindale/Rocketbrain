'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const name = 'rb_workspace_function_021';
const qualified = 'rocketbrain_fixture.' + name;
const definition = 'workspace-function-definition-021.sql';
const callerA = 'workspace-function-caller-plain-021.sql';
const callerB = 'workspace-function-caller-cte-021.sql';
const procedure = 'workspace-same-name-procedure-021.sql';
const sameName = 'CALL ' + qualified + '(9, @separate_procedure);';
const proofLabel = 'Database workspace stored function signature → Ctrl+F6';

function seedWorkspaceFunctionSignature(project) {
  const sources = [
    [definition, ['DELIMITER //', 'CREATE FUNCTION ' + qualified + '(units INT, price BIGINT)',
      'RETURNS BIGINT DETERMINISTIC NO SQL', 'BEGIN', '  RETURN units * 100 + price;', 'END//', 'DELIMITER ;'].join('\n')],
    [callerA, 'SELECT COALESCE(' + qualified + '(8, 15), 0) AS computed;'],
    [callerB, 'WITH c AS (SELECT ' + qualified + '(6, 12) AS computed) SELECT computed FROM c;'],
    [procedure, sameName]
  ];
  for (const [file, source] of sources) fs.writeFileSync(path.join(project, file), source + '\n', { flag: 'wx' });
}

async function exerciseWorkspaceFunctionSignature(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const choose = name => picker.getByText(name, { exact: true }).first().click({ timeout: 15000 });
  const visible = text => page.waitForFunction(value =>
    [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(value)),
  text, { timeout: 10000 });
  await openSqlFixture(page, definition);
  await placeCursor(page, name, 1);
  await page.keyboard.press('Control+F6');
  await choose('price');
  await choose('Position 1');
  await picker.getByText('Review Signature · ' + qualified, { exact: true }).waitFor({ timeout: 10000 });
  for (const [caller, args] of [[callerA, '(15, 8)'], [callerB, '(12, 6)']]) {
    await choose(caller);
    await visible(qualified + args);
  }
  await choose('Apply Source Changes');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await openSqlFixture(page, definition);
  await visible(qualified + '(price BIGINT, units INT)');
  for (const [caller, args] of [[callerA, '(15, 8)'], [callerB, '(12, 6)']]) {
    await openSqlFixture(page, caller);
    await visible(qualified + args);
  }
  await openSqlFixture(page, procedure);
  await visible(sameName);
  step(proofLabel, 'Compared two schema-qualified function invocation diffs, applied both with the declaration, and checked the separate procedure call.');
}

module.exports = { seedWorkspaceFunctionSignature, exerciseWorkspaceFunctionSignature, proofLabel };
