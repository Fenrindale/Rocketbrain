'use strict';

const proofLabels = {
  D013: 'Live waiting Oracle target → Ctrl+Alt+F5',
  D150: 'Paused Oracle routine → Alt+Shift+F8',
  D152: 'Paused Oracle multiple calls → Shift+F7',
  D153: 'Paused filtered Oracle routine → Alt+Shift+F7',
  D156: 'Paused Oracle routine → Ctrl+Alt+F9'
};

async function exerciseOracleSmartStep(page, step, { fixture, wait, frame, select, launch, picker, resumeOracle }) {
  await select(page, 'RB_PROBE_SMART', 'RB_PROBE_TEST.RB_PROBE_SECOND(v_number)');
  await page.keyboard.press('Control+F8');
  await select(page, 'RB_PROBE_SMART', 'RETURN v_number;');
  await page.keyboard.press('Control+F8');
  await launch(page, fixture, false);
  await wait(event => event.stop === 'entry', 'The Oracle Smart Step Into run did not start.');
  await resumeOracle(page);
  await frame('RB_PROBE_SMART', 6);
  await page.keyboard.press('Shift+F7');
  await picker(page).getByText('Smart Step Into', { exact: true }).first().waitFor({ timeout: 12000 });
  await picker(page).getByText('RB_PROBE_SECOND', { exact: true }).first().click({ timeout: 12000 });
  await wait(event => event.frame === 'RB_PROBE_SECOND', 'Smart Step Into did not enter the selected Oracle callee.');
  await resumeOracle(page);
  await frame('RB_PROBE_SMART', 7);
  await page.keyboard.press('Control+F2');
  await wait(event => event.terminated, 'The installed Oracle Smart Step Into session did not end.');
  step(proofLabels.D152, 'Entered the selected second call with its caller breakpoint installed, then reached the separate ordinary breakpoint.');
}

async function exerciseOracleExtended(page, step, { fixture, wait, frame, select, launch, approveTarget, currentLine, picker, resumeOracle }) {
  const nestedCall = 'v_total := RB_PROBE_TEST.RB_PROBE_HELPER(v_total);';
  const calcLine = 'v_total := v_total * 3;';
  const stop = async () => {
    await page.keyboard.press('Control+F2');
    await wait(event => event.terminated, 'The installed Oracle debug session did not end.');
  };

  await select(page, 'RB_PROBE_CALCULATE', calcLine);
  await page.keyboard.press('Control+Alt+F5');
  await page.getByRole('button', { name: 'Start Target for Attachment', exact: true }).first().click({ timeout: 12000 });
  await approveTarget(page, fixture, 'Start Target');
  await page.getByText(/Oracle target is waiting\./u).first().waitFor({ timeout: 45000 });
  await select(page, 'RB_PROBE_CALCULATE', calcLine);
  await page.keyboard.press('Control+Alt+F5');
  await picker(page).getByText('Attach to Process', { exact: true }).first().waitFor({ timeout: 12000 });
  await picker(page).getByText('RB_PROBE_TEST.RB_PROBE_CALCULATE', { exact: true }).first().click({ timeout: 12000 });
  await wait(event => event.stop === 'entry', 'The waiting owned Oracle target did not attach.');
  await resumeOracle(page);
  await frame('RB_PROBE_CALCULATE', 7);
  step(proofLabels.D013, 'Started the approved Oracle target, attached to the waiting process, and stopped at the ordinary source breakpoint.');
  await stop();

  await select(page, 'RB_PROBE_NESTED', nestedCall);
  await launch(page, fixture, false);
  await wait(event => event.stop === 'entry', 'The forced-step Oracle run did not start.');
  await resumeOracle(page);
  await frame('RB_PROBE_NESTED', 7);
  await page.keyboard.press('Alt+Shift+F8');
  await frame('RB_PROBE_NESTED', 8);
  step(proofLabels.D150, 'Skipped the callee and stopped on the next executable line of the caller routine.');
  await stop();

  await select(page, 'RB_PROBE_CALCULATE', calcLine);
  await launch(page, fixture, false);
  await wait(event => event.stop === 'entry', 'The forced-cursor Oracle run did not start.');
  await currentLine(page).filter({ hasText: 'RETURN v_total;' }).first().click();
  await page.keyboard.press('Control+Alt+F9');
  await frame('RB_PROBE_CALCULATE', 10);
  step(proofLabels.D156, 'Bypassed the ordinary breakpoint on line 7 and stopped on the requested return line.');
  await stop();

  async function pausedAtCall(routine, call) {
    await select(page, routine, call);
    await page.keyboard.press('Control+F8');
    await launch(page, fixture, false);
    await wait(event => event.stop === 'entry', 'The Oracle call run did not start.');
    await resumeOracle(page);
    await frame(routine, 6);
  }
  await pausedAtCall('RB_PROBE_FILTER', 'v_number := RB_PROBE_TEST.RB_PROBE_FIRST(v_number);');
  await page.keyboard.press('Alt+Shift+F7');
  await wait(event => event.frame === 'RB_PROBE_FIRST', 'Forced step did not enter the filtered Oracle callee.');
  step(proofLabels.D153, 'Entered the exact callee configured in the ordinary step skip list.');
  await stop();

  await exerciseOracleSmartStep(page, step, { fixture, wait, frame, select, launch, picker, resumeOracle });
}

module.exports = { exerciseOracleExtended, exerciseOracleSmartStep, proofLabels };
