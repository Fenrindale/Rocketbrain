'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const driverName = 'Owned Oracle Probe JDBC';
const profileName = 'Owned Oracle Free';
const routines = ['RB_PROBE_CALCULATE', 'RB_PROBE_NESTED', 'RB_PROBE_RECURSE', 'RB_PROBE_SMART', 'RB_PROBE_FILTER'];
const picker = page => page.locator('.quick-input-widget:visible').first();
const editor = page => page.locator('[id="workbench.parts.editor"]');
const currentLine = page => editor(page).locator('.monaco-editor .view-line:visible');
const contextualFile = 'OracleContextCall020.sql';
const contextualCall = "RB_PROBE_TEST.RB_PROBE_CONTEXT_CALL(7, 'O''Brien; END;')";
const contextualProofLabel = 'Oracle anonymous procedure call → Shift+F9';
const packageFile = 'OraclePackageCall020.sql';
const packageCall = "RB_PROBE_TEST.RB_PROBE_PACKAGE.RUN_JOB(7, 'O''Brien; END;')";
const siblingFile = 'OraclePackageSibling022.sql';
const siblingCall = 'RB_PROBE_TEST.RB_PROBE_SIBLINGS.RUN_STAGE(5)';
const siblingProofLabel = 'Oracle package siblings on one line → Shift+F7';
const packageProofLabels = {
  D145: 'Oracle public package procedure call → Shift+F9',
  D152: 'Paused Oracle package caller → Shift+F7'
};
const recordFile = 'OracleLocalRecord021.sql';
const recordCall = 'RB_PROBE_TEST.RB_PROBE_RECORD(5)';
const recordProofLabels = {
  D158: 'Paused Oracle local record expression → Alt+F8',
  D159: 'Oracle local record field at caret → Ctrl+Alt+F8'
};
const typedFile = 'OracleTypedScalars022.sql';
const typedCall = 'RB_PROBE_TEST.RB_PROBE_TYPED(5)';
const typedScalarProofLabels = {
  D158: 'Paused Oracle BOOLEAN and DATE expression → Alt+F8',
  D159: 'Oracle DATE local at caret → Ctrl+Alt+F8'
};
const expandRecordProofLabels = {
  D158: 'Oracle dialog expands a local RECORD → Alt+F8',
  D159: 'Oracle debug hover expands a local RECORD → Ctrl+Alt+F8'
};

async function waitForPausedOracle(page) {
  await page.waitForFunction(() => [...document.querySelectorAll('.debug-toolbar .action-label')]
    .some(action => /\bContinue\b/.test(action.getAttribute('aria-label') || action.getAttribute('title') || '') &&
      action.getAttribute('aria-disabled') !== 'true' && !action.classList.contains('disabled')),
  undefined, { timeout: 15000 });
}

async function resumeOracle(page) {
  await waitForPausedOracle(page);
  await page.keyboard.press('F9');
}

function oracleFixture() {
  const directory = fs.realpathSync(process.env.RB_DESKTOP_ORACLE_FIXTURE_DIR);
  const file = name => path.join(directory, name);
  const [service, container, database] = fs.readFileSync(file('oracle-identity.txt'), 'utf8').trim().split(/\r?\n/);
  assert.equal(container, 'FREEPDB1');
  assert.match(service, /^[a-z\d._-]+$/iu);
  assert.match(database, /^[A-Z\d_$#]+$/u);
  const jdbc = file('ojdbc17-23.26.4.0.0.jar');
  const sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(jdbc)).digest('hex');
  assert.equal(sha, '2ba32dbf0a3a51f5690416c1225f26a5f9c190589bf9a23c8c1b54b9aaef167e');
  return {
    file, jdbc, sha,
    profile: { name: profileName, driver: driverName, port: 39621, service, container, database,
      login: 'RB_PROBE_TEST', variables: ['V_TOTAL', 'V_NUMBER'], skipStepInto: ['RB_PROBE_FIRST'] }
  };
}

function seedOracleProbe(project, fixture) {
  for (const routine of routines) {
    const source = fs.readFileSync(fixture.file(routine + '.sql'), 'utf8');
    assert.match(source, new RegExp('^FUNCTION\\s+' + routine + '\\(', 'iu'));
    fs.writeFileSync(path.join(project, routine + '.sql'), source, { flag: 'wx' });
  }
  if (process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS === 'context-call') {
    fs.writeFileSync(path.join(project,contextualFile),'BEGIN\n  ' + contextualCall + ';\nEND;\n/\n',{flag:'wx'});
  }
  if (process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS === 'package-context') {
    fs.writeFileSync(path.join(project, packageFile), 'BEGIN\n  ' + packageCall + ';\nEND;\n/\n', { flag: 'wx' });
  }
  if (['package-sibling','package-evaluation'].includes(process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS)) {
    fs.writeFileSync(path.join(project, siblingFile), 'BEGIN\n  ' + siblingCall + ';\nEND;\n/\n', { flag: 'wx' });
  }
  if (['record-field', 'record-expand'].includes(process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS)) {
    fs.writeFileSync(path.join(project, recordFile), 'BEGIN\n  ' + recordCall + ';\nEND;\n/\n', { flag: 'wx' });
  }
  if (process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS === 'typed-scalars') {
    fs.writeFileSync(path.join(project, typedFile), 'BEGIN\n  ' + typedCall + ';\nEND;\n/\n', { flag: 'wx' });
  }
}

async function select(page, source, substring) {
  await openSqlFixture(page, source + '.sql');
  const row = currentLine(page).filter({ hasText: substring }).first();
  await row.click({ timeout: 10000 });
  return row;
}

async function showValue(page, title, value) {
  try {
    await picker(page).locator('.quick-input-title').getByText(title, { exact: true }).waitFor({ timeout: 15000 });
    await picker(page).locator('input').first().fill(value, { timeout: 10000 });
    await page.keyboard.press('Enter');
  } catch {
    throw Error('Oracle input dialog did not accept ' + title);
  }
}

async function approveTarget(page, fixture, button) {
  await showValue(page, 'Oracle routine arguments', '[{"type":"NUMBER","value":"5"}]');
  const password = fs.readFileSync(fixture.file('fixture-password.txt'), 'utf8').trim();
  assert.match(password, /^Rf_[A-F0-9]{32}_F9$/u);
  await showValue(page, 'Oracle password', password);
  await page.locator('.monaco-dialog-box:visible').getByRole('button', { name: button, exact: true })
    .click({ timeout: 12000 });
}

async function launch(page, fixture, choose) {
  await page.keyboard.press(choose ? 'Alt+Shift+F9' : 'Shift+F9');
  if (choose) {
    await picker(page).locator('.quick-input-title').getByText('Oracle Debug Configurations', { exact: true }).waitFor({ timeout: 12000 });
    await picker(page).getByText(profileName, { exact: true }).first().click({ timeout: 12000 });
  }
  await approveTarget(page, fixture, 'Debug Routine');
}

function stoppedReader(output) {
  const log = path.join(output, 'oracle-debug-events.jsonl');
  let index = 0;
  return async (condition, message) => {
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      const data = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(item => item.endsWith('}')) : [];
      while (index < data.length) {
        const event = JSON.parse(data[index++]);
        if (condition(event)) return event;
      }
      await delay(120);
    }
    throw Error(message);
  };
}

async function exerciseOracleProbe(page, step, project, fixture) {
  const wait = stoppedReader(path.dirname(project));
  const frame = (name, line) => wait(event => event.frame === name && event.line === line, 'Oracle did not pause at ' + name + ':' + line);
  const focus = process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS;
  if (['package-sibling','package-evaluation'].includes(focus)) {
    await openSqlFixture(page, siblingFile);
    await placeCursor(page, siblingCall, 12);
    await page.keyboard.press('Shift+F9');
    const password = fs.readFileSync(fixture.file('fixture-password.txt'), 'utf8').trim();
    assert.match(password, /^Rf_[A-F0-9]{32}_F9$/u);
    await showValue(page, 'Oracle password', password);
    await page.locator('.monaco-dialog-box:visible').getByRole('button', { name: 'Debug Routine', exact: true })
      .click({ timeout: 12000 });
    await wait(event => event.stop === 'entry', 'The package sibling fixture did not start.');
    await waitForPausedOracle(page);
    const packageFrame = event => event.frame === 'RB_PROBE_SIBLINGS' && event.line > 0;
    await page.keyboard.press('F7');
    let place = await wait(packageFrame, 'Oracle did not enter the package caller.');
    for (let attempt = 0; attempt < 5 && place.line < 17; attempt++) {
      await page.keyboard.press('F8');
      place = await wait(packageFrame, 'Oracle did not step in the package caller.');
    }
    assert.equal(place.line, 17);
    await currentLine(page).filter({ hasText: 'FIRST_STEP(v_total); v_total := SECOND_STEP(v_total)' }).first().waitFor({ timeout: 12000 });
    await page.keyboard.press('Shift+F7');
    await picker(page).getByText('Smart Step Into', { exact: true }).first().waitFor({ timeout: 12000 });
    await picker(page).getByText('RB_PROBE_SIBLINGS.FIRST_STEP', { exact: true }).first().waitFor({ timeout: 12000 });
    await picker(page).getByText('RB_PROBE_SIBLINGS.SECOND_STEP', { exact: true }).first().click({ timeout: 12000 });
    await wait(event => packageFrame(event) && event.line >= 8 && event.line <= 13, 'Oracle did not enter the selected second package member.');
    await page.keyboard.press('Alt+F8');
    const scopedExpression = focus === 'package-evaluation';
    const name = scopedExpression ? 'P_SEED * 2 + V_VALUE' : 'P_SEED';
    await showValue(page, 'Evaluate Expression', name);
    await page.getByText(name + ' = ' + (scopedExpression ? '45' : '15'), {exact:true}).first().waitFor({ timeout: 12000 });
    if (scopedExpression) step('Oracle selected package member expression → Alt+F8',
      'Used only the exact selected package member scope to read its two local operands in Oracle.');
    await page.keyboard.press('Control+F2');
    await wait(event => event.terminated, 'The package sibling fixture session did not stop.');
    step(siblingProofLabel, 'Presented two compiler-resolved sibling calls and entered the selected second member with P_SEED=15.');
    return;
  }
  if (['record-field', 'record-expand', 'typed-scalars'].includes(focus)) {
    const typed = focus === 'typed-scalars';
    const routine = typed ? 'RB_PROBE_TYPED' : 'RB_PROBE_RECORD';
    await openSqlFixture(page, typed ? typedFile : recordFile);
    await placeCursor(page, typed ? typedCall : recordCall, 12);
    await page.keyboard.press('Shift+F9');
    const password = fs.readFileSync(fixture.file('fixture-password.txt'), 'utf8').trim();
    assert.match(password, /^Rf_[A-F0-9]{32}_F9$/u);
    await showValue(page, 'Oracle password', password);
    await page.locator('.monaco-dialog-box:visible').getByRole('button', { name: 'Debug Routine', exact: true })
      .click({ timeout: 12000 });
    await wait(event => event.stop === 'entry', 'The owned Oracle scalar fixture did not start.');
    const target = event => event.frame === routine && event.line > 0;
    const stepToFrame = async key => {
      await waitForPausedOracle(page);
      await page.keyboard.press(key);
      const stopped = await wait(event => event.stop || event.terminated, 'Oracle did not report a fresh stop after ' + key + '.');
      assert.equal(Boolean(stopped.terminated), false, 'Oracle ended before the expected scalar fixture line.');
      return wait(target, 'Oracle did not pause in the expected scalar fixture after ' + key + '.');
    };
    const executionLine = typed ? 12 : 7;
    let place = await stepToFrame('F7');
    for (let attempt = 0; attempt < executionLine && place.line < executionLine; attempt++) {
      place = await stepToFrame('F8');
    }
    assert.equal(place.line, executionLine);
    await waitForPausedOracle(page);
    await currentLine(page).filter({ hasText: 'INSERT INTO RB_PROBE_TEST.RB_PROBE_EVENTS' }).first().waitFor({ timeout: 12000 });
    if (focus === 'record-expand') {
      await page.keyboard.press('Alt+F8');
      await showValue(page, 'Evaluate Expression', 'v_state');
      const fieldPicker = picker(page);
      await fieldPicker.getByText('v_state · RECORD', { exact: true }).waitFor({ timeout: 12000 });
      const rows = fieldPicker.locator('.monaco-list-row');
      await rows.filter({ hasText: /\bAMOUNT\b/u }).getByText('7', { exact: true }).first().waitFor({ timeout: 12000 });
      await rows.filter({ hasText: /\bABSENT\b/u }).getByText('NULL', { exact: true }).first().waitFor({ timeout: 12000 });
      step(expandRecordProofLabels.D158, 'Expanded the evaluated Oracle record and showed supported fields and the exact NULL value.');
      await page.keyboard.press('Escape');
      await fieldPicker.waitFor({ state: 'hidden', timeout: 12000 });
      await placeCursor(page, 'v_state state_t;', 2);
      const hover = page.locator('.debug-hover-widget .debug-hover-tree:visible').first();
      // Establish that the caret is ready and no automatic mouse hover owns this proof.
      await page.mouse.move(1, 1);
      if (await hover.isVisible()) await page.keyboard.press('Escape');
      await hover.waitFor({ state: 'hidden', timeout: 12000 });
      await editor(page).locator('.monaco-editor.focused:visible').first().waitFor({ timeout: 5000 });
      await page.keyboard.press('Control+Alt+F8');
      await hover.getByRole('treeitem', { name: /AMOUNT.*7/u }).first().waitFor({ timeout: 12000 });
      await hover.getByRole('treeitem', { name: /ABSENT.*NULL/u }).first().waitFor({ timeout: 12000 });
      step(expandRecordProofLabels.D159, 'Opened the native debug hover on the record name and displayed the live Oracle fields.');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+F2');
      await wait(event => event.terminated, 'The record expansion fixture did not stop.');
      return;
    }
    await page.keyboard.press('Alt+F8');
    const expression = typed ? 'v_ready AND v_status.due - v_start = 0.5' : 'v_state.amount * 2 + length(v_state.label)';
    await showValue(page, 'Evaluate Expression', expression);
    await page.getByText(expression + ' = ' + (typed ? 'TRUE' : '22'), { exact: true }).first().waitFor({ timeout: 12000 });
    if (typed) step(typedScalarProofLabels.D158, 'Evaluated the actual Boolean condition and half-day difference returned by an Oracle DATE record field.');
    else step(recordProofLabels.D158, 'Evaluated an entered expression with two different typed fields from the paused Oracle RECORD.');
    if (typed) await placeCursor(page, 'OR v_start <> DATE', 5);
    else await placeCursor(page, 'VALUES(v_state.amount + LENGTH(v_state.label))', 17);
    await page.keyboard.press('Control+Alt+F8');
    await page.getByText(typed ? 'v_start = 2026-11-30T14:15:16' : 'v_state.amount = 7', { exact: true }).first().waitFor({ timeout: 12000 });
    if (typed) step(typedScalarProofLabels.D159, 'Quick evaluation showed the Oracle DATE local with its original time to the second.');
    else step(recordProofLabels.D159, 'Quick evaluation used the complete Oracle record field at the caret without a selection.');
    await page.keyboard.press('Control+F2');
    await wait(event => event.terminated, 'The local Oracle record debug session did not stop.');
    return;
  }
  if (focus === 'package-context') {
    await openSqlFixture(page, packageFile);
    await placeCursor(page, packageCall, 12);
    await page.keyboard.press('Shift+F9');
    const password = fs.readFileSync(fixture.file('fixture-password.txt'), 'utf8').trim();
    assert.match(password, /^Rf_[A-F0-9]{32}_F9$/u);
    await showValue(page, 'Oracle password', password);
    await page.locator('.monaco-dialog-box:visible').getByText('RB_PROBE_TEST.RB_PROBE_PACKAGE.RUN_JOB', { exact: false })
      .first().waitFor({ timeout: 12000 });
    await page.locator('.monaco-dialog-box:visible').getByRole('button', { name: 'Debug Routine', exact: true })
      .click({ timeout: 12000 });
    await wait(event => event.stop === 'entry', 'The contextual Oracle package did not start.');
    await waitForPausedOracle(page);
    const target = event => event.frame === 'RB_PROBE_PACKAGE' && event.line > 0;
    await page.keyboard.press('F7');
    let place = await wait(target, 'Oracle did not enter the deployed package body.');
    for (let attempt = 0; attempt < 4 && place.line < 6; attempt++) {
      await page.keyboard.press('F8');
      place = await wait(target, 'Oracle did not pause in the captured package body.');
    }
    assert.equal(place.line, 6);
    await currentLine(page).filter({ hasText: /PACKAGE\s+BODY\s+RB_PROBE_PACKAGE\s+AS/u }).first().waitFor({ timeout: 12000 });
    await page.keyboard.press('Alt+F8');
    await showValue(page, 'Evaluate Expression', 'V_TOTAL');
    await page.getByText(/V_TOTAL\s*=\s*20\s*$/u).first().waitFor({ timeout: 12000 });
    step(packageProofLabels.D145, 'Launched the bounded own-schema call and read the live scalar 20 in the verified package body.');
    await page.keyboard.press('Shift+F7');
    await picker(page).getByText('Smart Step Into', { exact: true }).first().waitFor({ timeout: 12000 });
    await picker(page).getByText('RB_PROBE_FIRST', { exact: true }).first().waitFor({ timeout: 12000 });
    await picker(page).getByText('RB_PROBE_SECOND', { exact: true }).first().click({ timeout: 12000 });
    await wait(event => event.frame === 'RB_PROBE_SECOND', 'Smart Step Into did not enter the selected call from the package body.');
    step(packageProofLabels.D152, 'Presented both explicit stand-alone calls in the package-body line and entered the selected second one.');
    await page.keyboard.press('Control+F2');
    await wait(event => event.terminated, 'The contextual Oracle package debug session did not stop.');
    return;
  }
  if (focus === 'context-call') {
    await openSqlFixture(page,contextualFile);
    await placeCursor(page,contextualCall,12);
    await page.keyboard.press('Shift+F9');
    const password = fs.readFileSync(fixture.file('fixture-password.txt'),'utf8').trim();
    assert.match(password,/^Rf_[A-F0-9]{32}_F9$/u);
    await showValue(page,'Oracle password',password);
    await page.locator('.monaco-dialog-box:visible').getByRole('button',{name:'Debug Routine',exact:true}).click({timeout:12000});
    await wait(event => event.stop === 'entry','The contextual Oracle procedure did not start.');
    const target = event => event.frame === 'RB_PROBE_CONTEXT_CALL' && event.line > 0;
    await page.keyboard.press('F7');
    let place = await wait(target,'Oracle did not enter the deployed procedure from the block.');
    for (let attempt = 0; attempt < 4 && place.line < 6; attempt++) {
      await page.keyboard.press('F8');
      place = await wait(target,'Oracle did not step in the observed deployed source.');
    }
    assert.equal(place.line,6);
    await currentLine(page).filter({hasText:'INSERT INTO RB_PROBE_TEST.RB_PROBE_EVENTS'}).first().waitFor({timeout:12000});
    await page.keyboard.press('Alt+F8');
    await showValue(page,'Evaluate Expression','V_TOTAL');
    await page.getByText(/V_TOTAL\s*=\s*20\s*$/u).first().waitFor({timeout:12000});
    await page.keyboard.press('Control+F2');
    await wait(event => event.terminated,'The contextual Oracle session did not stop.');
    step(contextualProofLabel,'Parsed the saved call, opened the deployed procedure, paused at its exact line and observed the live value 20 from the typed inputs.');
    return;
  }
  if (focus === 'smart-step') {
    return require('./desktop-native-oracle-extended-016.cjs').exerciseOracleSmartStep(page, step, {
      fixture, wait, frame, select, launch, picker, resumeOracle
    });
  }
  if (focus === 'selection') {
    await select(page, 'RB_PROBE_CALCULATE', 'v_total := v_total * 3;');
    await page.keyboard.press('Control+F8');
    await launch(page, fixture, false);
    await wait(event => event.stop === 'entry', 'The Oracle selection run did not start.');
    await resumeOracle(page);
    await frame('RB_PROBE_CALCULATE', 7);
    step('Saved Oracle routine → Shift+F9', 'The current saved Oracle function started under Probe and paused on its exact executable line.');
    await placeCursor(page, 'v_total := v_total * 3;', 3);
    await page.keyboard.press('Alt+F8');
    await showValue(page, 'Evaluate Expression', 'round(abs(-v_total) * 1.125, 2)');
    await page.getByText(/round\(abs\(-v_total\)\s*\*\s*1[.]125,\s*2\)\s*=\s*7[.]88\s*$/iu).first()
      .waitFor({ timeout: 12000 });
    step('Paused Oracle built-in expression → Alt+F8', 'Evaluated nested numeric built-ins over a real paused Oracle scalar and observed 7.88.');
    await require('./desktop-native-oracle-expressions-018.cjs').exerciseOracleSelectedExpression(page, step, fixture, wait);
    await page.keyboard.press('Control+F2');
    await wait(event => event.terminated, 'The Oracle selection run did not end.');
    return;
  }
  if (focus) throw Error('Choose the Oracle native focus selection, smart-step, context-call, package-context, package-sibling, record-field, record-expand or typed-scalars.');
  const row = await select(page, 'RB_PROBE_CALCULATE', 'v_total := v_total * 3;');
  await page.keyboard.press('Control+F8');
  await page.keyboard.press('Alt+5');
  await page.getByText('Breakpoints', { exact: true }).first().waitFor({ timeout: 12000 });
  step('Oracle editor → Alt+5', 'Opened the Debug tool with its Breakpoints view from the deployed routine.');
  await currentLine(page).filter({ hasText: 'v_total := p_seed + 2;' }).first().click();
  await page.keyboard.press('Control+Shift+F8');
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.debug-pane, .debug-view-content, .breakpoints')),
    undefined, { timeout: 12000 });
  step('Oracle editor → Ctrl+Shift+F8', 'Focused the Breakpoints tool for the deployed Oracle routine.');
  await row.click();
  await launch(page, fixture, true);
  await wait(event => event.stop === 'entry', 'Oracle did not start its authenticated Probe session.');
  step('Oracle editor → Alt+Shift+F9', 'Selected the approved Oracle Free profile, authenticated, and opened the live Probe session.');

  await resumeOracle(page);
  await frame('RB_PROBE_CALCULATE', 7);
  step('Paused Oracle → F9', 'Resumed past entry and reached the preselected executable line in the real Oracle routine.');
  step('Oracle editor → Ctrl+F8', 'A breakpoint created with the shortcut before launch stopped the actual Oracle routine at its exact line.');
  await row.click();
  await page.keyboard.press('Alt+F8');
  const extended = process.env.RB_DESKTOP_SMOKE_ORACLE_EXTENDED === '1';
  let expressionFailure;
  await showValue(page, 'Evaluate Expression', 'V_TOTAL');
  await page.getByText(/V_TOTAL\s*=\s*7\s*$/u).first().waitFor({ timeout: 10000 });
  step('Paused Oracle → Alt+F8', 'Read V_TOTAL = 7 from the suspended Oracle frame.');
  await placeCursor(page, 'v_total := v_total * 3;', 3);
  await page.keyboard.press('Control+Alt+F8');
  await page.getByText(/v_total\s*=\s*7\s*$/iu).last().waitFor({ timeout: 10000 });
  step('Paused Oracle editor → Ctrl+Alt+F8', 'Read the scalar under the editor caret from the same suspended Oracle frame.');
  if (extended) {
    try { await require('./desktop-native-oracle-expressions-018.cjs').exerciseOracleExpressionShortcuts(page, step, fixture); }
    catch (error) { expressionFailure = error; }
  }
  await page.keyboard.press('F8');
  await frame('RB_PROBE_CALCULATE', 8);
  step('Paused Oracle → F8', 'Stepped over the multiplication in real Oracle and stopped at the next executable line.');
  await currentLine(page).filter({ hasText: 'RETURN v_total;' }).first().click();
  await page.keyboard.press('Alt+F9');
  await frame('RB_PROBE_CALCULATE', 10);
  step('Paused Oracle editor → Alt+F9', 'The ordinary cursor key stopped at the exact return line in the real Oracle routine.');
  await page.keyboard.press('Control+F2');
  await wait(event => event.terminated, 'The private Probe session did not end.');
  step('Paused Oracle → Ctrl+F2', 'Terminated the current Oracle debugger and its paired private sessions.');

  const nested = await select(page, 'RB_PROBE_NESTED', 'v_total := RB_PROBE_TEST.RB_PROBE_HELPER(v_total);');
  await page.keyboard.press('Control+F8');
  await launch(page, fixture, false);
  await wait(event => event.stop === 'entry', 'Oracle did not start the current nested routine.');
  step('Oracle editor → Shift+F9', 'Launched the focused deployed Oracle routine with its approved configuration.');
  await resumeOracle(page);
  await frame('RB_PROBE_NESTED', 7);
  await nested.click();
  await openSqlFixture(page, 'RB_PROBE_RECURSE.sql');
  await page.keyboard.press('Alt+F10');
  await editor(page).getByRole('tab', { name: /RB_PROBE_NESTED\.sql/, selected: true }).first().waitFor({ timeout: 12000 });
  step('Paused Oracle → Alt+F10', 'Returned from another open SQL file to the stopped Oracle routine.');
  await page.keyboard.press('F7');
  await wait(event => event.frame === 'RB_PROBE_HELPER', 'Oracle did not step into the called function.');
  step('Paused Oracle → F7', 'Stepped into the exact helper called by the suspended Oracle routine.');
  await page.keyboard.press('Shift+F8');
  await wait(event => event.frame === 'RB_PROBE_NESTED' && [7, 8].includes(event.line), 'Oracle did not return to the caller frame.');
  step('Paused Oracle → Shift+F8', 'Returned from the helper to its caller frame in the actual Oracle debugger.');
  await page.keyboard.press('Control+F2');
  await wait(event => event.terminated, 'The second private Probe session did not end.');
  if (extended) {
    await require('./desktop-native-oracle-extended-016.cjs').exerciseOracleExtended(page, step, {
      fixture, wait, frame, select, launch, approveTarget, currentLine, picker, resumeOracle
    });
  }
  if (process.env.RB_DESKTOP_SMOKE_ORACLE_PROPERTIES === '1') {
    await require('./desktop-native-oracle-properties-018.cjs').exerciseOracleBreakpointProperties(page, step, {
      fixture, wait, frame, select, launch, picker, resumeOracle
    });
  }
  if (expressionFailure) throw expressionFailure;
}

module.exports = { driverName, oracleFixture, seedOracleProbe, exerciseOracleProbe, routines };
