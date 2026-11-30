'use strict';

const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

// The owned RB_PROBE_CALCULATE fixture is already paused at executable line 7.
async function exerciseOracleExpressionShortcuts(page, step) {
  const editorLine = 'v_total := v_total * 3;';
  await placeCursor(page, editorLine, 0);
  await page.keyboard.press('Alt+F8');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Evaluate Expression', { exact: true }).waitFor({ timeout: 10000 });
  const expression = '(v_total + 1) * 2';
  await picker.locator('input').first().fill(expression);
  await page.keyboard.press('Enter');
  await page.getByText(expression + ' = 16', { exact: true }).first().waitFor({ timeout: 12000 });
  step('Paused Oracle frame → Alt+F8', 'Evaluated the entered arithmetic expression using the real paused Oracle value.');

  const selection = 'v_total * 3';
  await placeCursor(page, editorLine, editorLine.indexOf(selection) - 1);
  for (let i = 0; i < selection.length; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Control+Alt+F8');
  await page.getByText(selection + ' = 21', { exact: true }).first().waitFor({ timeout: 12000 });
  step('Selected Oracle expression → Ctrl+Alt+F8', 'Evaluated the selected expression directly while the same Oracle frame remained paused.');
}

module.exports = { exerciseOracleExpressionShortcuts };
