'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const driverName = 'Owned Oracle Probe JDBC';
const profileName = 'Owned Oracle Free';
const routines = ['RB_PROBE_CALCULATE', 'RB_PROBE_NESTED', 'RB_PROBE_RECURSE'];
const picker = page => page.locator('.quick-input-widget:visible').first();
const debugView = page => page.locator('.debug-pane:visible');
const editor = page => page.locator('[id="workbench.parts.editor"]');
const currentLine = page => editor(page).locator('.monaco-editor .view-line:visible');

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
      login: 'RB_PROBE_TEST', variables: ['V_TOTAL'] }
  };
}

function seedOracleProbe(project, fixture) {
  for (const routine of routines) {
    const source = fs.readFileSync(fixture.file(routine + '.sql'), 'utf8');
    assert.match(source, new RegExp('^FUNCTION\\s+' + routine + '\\(', 'iu'));
    fs.writeFileSync(path.join(project, routine + '.sql'), source, { flag: 'wx' });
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

async function launch(page, fixture, choose) {
  await page.keyboard.press(choose ? 'Alt+Shift+F9' : 'Shift+F9');
  if (choose) {
    await picker(page).locator('.quick-input-title').getByText('Oracle Debug Configurations', { exact: true }).waitFor({ timeout: 12000 });
    await picker(page).getByText(profileName, { exact: true }).first().click({ timeout: 12000 });
  }
  await showValue(page, 'Oracle routine arguments', '[{"type":"NUMBER","value":"5"}]');
  const password = fs.readFileSync(fixture.file('fixture-password.txt'), 'utf8').trim();
  assert.match(password, /^Rf_[A-F0-9]{32}_F9$/u);
  await showValue(page, 'Oracle password', password);
  await page.locator('.monaco-dialog-box:visible').getByRole('button', { name: 'Debug Routine', exact: true })
    .click({ timeout: 12000 });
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
  const row = await select(page, 'RB_PROBE_CALCULATE', 'v_total := v_total * 3;');
  await page.keyboard.press('Control+F8');
  await page.keyboard.press('Alt+5');
  await debugView(page).getByText('Breakpoints', { exact: true }).first().waitFor({ timeout: 12000 });
  step('Oracle editor → Alt+5', 'Opened the Debug tool with its Breakpoints view from the deployed routine.');
  await row.click();
  await page.keyboard.press('Control+Shift+F8');
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.debug-pane')), undefined, { timeout: 12000 });
  step('Oracle editor → Ctrl+Shift+F8', 'Focused the Breakpoints tool for the deployed Oracle routine.');
  await row.click();
  await launch(page, fixture, true);
  await wait(event => event.stop === 'entry', 'Oracle did not start its authenticated Probe session.');
  step('Oracle editor → Alt+Shift+F9', 'Selected the approved Oracle Free profile, authenticated, and opened the live Probe session.');

  await page.keyboard.press('F9');
  await frame('RB_PROBE_CALCULATE', 7);
  step('Paused Oracle → F9', 'Resumed past entry and reached the preselected executable line in the real Oracle routine.');
  step('Oracle editor → Ctrl+F8', 'A breakpoint created with the shortcut before launch stopped the actual Oracle routine at its exact line.');
  await row.click();
  await page.keyboard.press('Alt+F8');
  await showValue(page, 'Evaluate Oracle Scalar', 'V_TOTAL');
  await page.getByText(/V_TOTAL\s*=\s*7\s*$/u).first().waitFor({ timeout: 10000 });
  step('Paused Oracle → Alt+F8', 'Read V_TOTAL = 7 from the suspended Oracle frame.');
  await placeCursor(page, 'v_total := v_total * 3;', 3);
  await page.keyboard.press('Control+Alt+F8');
  await page.getByText(/v_total\s*=\s*7\s*$/iu).last().waitFor({ timeout: 10000 });
  step('Paused Oracle editor → Ctrl+Alt+F8', 'Read the scalar under the editor caret from the same suspended Oracle frame.');
  await page.keyboard.press('F8');
  await frame('RB_PROBE_CALCULATE', 8);
  step('Paused Oracle → F8', 'Stepped over the multiplication in real Oracle and stopped at the next executable line.');
  await page.keyboard.press('Control+F2');
  await wait(event => event.terminated, 'The private Probe session did not end.');
  step('Paused Oracle → Ctrl+F2', 'Terminated the current Oracle debugger and its paired private sessions.');
}

module.exports = { driverName, oracleFixture, seedOracleProbe, exerciseOracleProbe, routines };
