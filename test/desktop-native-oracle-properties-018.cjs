'use strict';

const assert = require('node:assert/strict');
const { pick } = require('./desktop-native-db-run-configurations.cjs');

const proofLabel = 'Owned Oracle breakpoint properties → Ctrl+Shift+F8';

// Run after the base owned Oracle smoke, which already set the line-7 breakpoint.
async function exerciseOracleBreakpointProperties(page, step, { fixture, select, launch, wait, frame, resumeOracle, picker }) {
  const name = 'RB_PROBE_CALCULATE';
  const multiplication = 'v_total := v_total * 3;';
  const insertion = 'INSERT INTO RB_PROBE_TEST.RB_PROBE_EVENTS';
  const result = 'RETURN v_total;';

  async function property(source, line, label, value, previous = '') {
    await select(page, name, source);
    await page.keyboard.press('Control+Shift+F8');
    await pick(page, 'Oracle Breakpoint · Line ' + line, label);
    const input = picker(page).locator('input').first();
    await picker(page).getByText('Oracle Breakpoint · ' + label, { exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await input.inputValue(), previous);
    await input.fill(value);
    await page.keyboard.press('Enter');
    await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  }

  await property(multiplication, 7, 'Condition', 'V_TOTAL > 99');
  await property(multiplication, 7, 'Pass Count', '2');
  await property(multiplication, 7, 'Condition', 'V_TOTAL > 99', 'V_TOTAL > 99');
  await select(page, name, insertion);
  await page.keyboard.press('Control+F8');
  await property(insertion, 8, 'Log Message', 'rb_property_probe_total={V_TOTAL}');
  await select(page, name, result);
  await page.keyboard.press('Control+F8');
  await launch(page, fixture, false);
  await wait(event => event.stop === 'entry', 'Oracle breakpoint property fixture did not start.');
  await resumeOracle(page);
  await wait(event => event.oracleBreakpointLog === 'rb_property_probe_total=21',
    'The owned logpoint did not emit the current scalar.');
  await frame(name, 10);
  await property(result, 10, 'Condition', 'V_TOTAL = 21');
  await page.keyboard.press('Control+F2');
  await wait(event => event.terminated, 'Oracle breakpoint property fixture did not terminate.');
  step(proofLabel, 'Saved the condition and pass count, logged the real scalar without stopping, and edited the ordinary paused breakpoint.');
}

module.exports = { exerciseOracleBreakpointProperties, proofLabel };
