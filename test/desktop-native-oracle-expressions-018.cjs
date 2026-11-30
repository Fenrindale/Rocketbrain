'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const editorLine = 'v_total := v_total * 3;';
const selection = 'v_total * 3';
const proofLabel = 'Selected Oracle expression → Ctrl+Alt+F8';

// The owned RB_PROBE_CALCULATE fixture is already paused at executable line 7.
async function exerciseOracleExpressionShortcuts(page, step, fixture) {
  await placeCursor(page, editorLine, 0);
  await page.keyboard.press('Alt+F8');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Evaluate Expression', { exact: true }).waitFor({ timeout: 10000 });
  const expression = '(v_total + 1) * 2';
  await picker.locator('input').first().fill(expression);
  await page.keyboard.press('Enter');
  await page.getByText(expression + ' = 16', { exact: true }).first().waitFor({ timeout: 12000 });
  step('Paused Oracle frame → Alt+F8', 'Evaluated the entered arithmetic expression using the real paused Oracle value.');
  await exerciseOracleSelectedExpression(page, step, fixture);
}

async function exerciseOracleSelectedExpression(page, step, fixture, wait) {
  const lines = fs.readFileSync(fixture.file('RB_PROBE_CALCULATE.sql'), 'utf8').split(/\r?\n/u);
  const row = lines.findIndex(line => line.includes(editorLine));
  assert.equal(row + 1, 7);
  const column = lines[row].indexOf(selection) + 1;
  assert.ok(column > 0);
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+g');
  await picker.locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(String(row + 1) + ':' + column);
  await page.keyboard.press('Enter');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  for (let i = 0; i < selection.length; i++) await page.keyboard.press('Shift+ArrowRight');
  if (wait) await wait(event => event.oracleSelectedExpression === true, 'The editor did not select the complete Oracle expression.');
  await page.keyboard.press('Control+Alt+F8');
  if (wait) {
    const event = await wait(event => event.oracleQuickEvaluate !== undefined, 'The shortcut did not send the selected Oracle expression to the debugger.');
    assert.equal(event.oracleQuickEvaluate, true, 'The owned current Oracle frame did not evaluate the selected expression to 21.');
  }
  await page.getByText(selection + ' = 21', { exact: true }).first().waitFor({ timeout: 12000 });
  step(proofLabel, 'Evaluated the exact editor selection directly while the same Oracle frame remained paused.');
}

module.exports = { exerciseOracleExpressionShortcuts, exerciseOracleSelectedExpression, proofLabel };
