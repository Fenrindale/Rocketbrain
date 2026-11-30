'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const name = 'rb_workspace_signature_020';
const qualified = 'rocketbrain_fixture.' + name;
const definition = 'workspace-signature-020.sql';
const callers = [
  { file: 'workspace-signature-first-020.sql', values: [8, 15], output: '@first' },
  { file: 'workspace-signature-second-020.sql', values: [6, 12], output: '@second' }
];
const proofLabel = 'Database SQL workspace signature → Ctrl+F6';

function seedWorkspaceSignature(project) {
  fs.writeFileSync(path.join(project, definition), [
    'DELIMITER //', 'CREATE PROCEDURE ' + qualified + '(IN units INT, OUT answer BIGINT, IN price BIGINT)',
    'BEGIN', '  SET answer = units * 100 + price;', 'END//', 'DELIMITER ;', ''
  ].join('\n'), { flag: 'wx' });
  for (const { file, values: [units, price], output } of callers) {
    fs.writeFileSync(path.join(project, file), `CALL ${qualified}(${units}, ${output}, ${price});\n`, { flag: 'wx' });
  }
}

async function exerciseWorkspaceSignature(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const choose = label => picker.getByText(label, { exact: true }).first().click({ timeout: 15000 });
  async function visible(expected) {
    await page.waitForFunction(expected => [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
      .some(line => line.getBoundingClientRect().height > 0 && line.textContent.replaceAll('\u00a0', ' ').includes(expected)),
    expected, { timeout: 10000 });
  }
  await openSqlFixture(page, definition);
  await placeCursor(page, name, 1);
  await page.keyboard.press('Control+F6');
  await choose('price');
  await choose('Position 1');
  await picker.getByText('Review Signature · ' + qualified, { exact: true }).waitFor({ timeout: 10000 });
  for (const { file, values: [units, price], output } of callers) {
    await choose(file);
    await visible(`CALL ${qualified}(${price}, ${units}, ${output});`);
  }
  await choose('Apply Source Changes');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await openSqlFixture(page, definition);
  await visible('IN price BIGINT, IN units INT, OUT answer BIGINT');
  for (const { file, values: [units, price], output } of callers) {
    await openSqlFixture(page, file);
    await visible(`CALL ${qualified}(${price}, ${units}, ${output});`);
  }
  step(proofLabel, 'Reviewed both caller diffs and changed the declaration and two separate SQL buffers together.');
}

module.exports = { seedWorkspaceSignature, exerciseWorkspaceSignature, proofLabel };
