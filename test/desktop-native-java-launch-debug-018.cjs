'use strict';

const assert = require('node:assert/strict');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const app = 'App.java';
const greeter = 'Greeter.java';
const javaConfig = 'Desktop smoke · Java App';
const mainLine = 'greeter.greet';
const returnLine = 'return "Hello " + name';
const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();
const selected = (page, name) => editor(page).getByRole('tab', { name: new RegExp(name.replace('.', '\\.')), selected: true }).first();
const timeout = 15000;
const proofLabels = {
  I012: 'Java debug configuration → Alt+Shift+F9',
  I152: 'Java run configuration → Alt+Shift+F10',
  I154: 'Paused Java debug session → Ctrl+F2',
  I163: 'Java Run to Cursor → Alt+F9',
  I168: 'Java line breakpoint → Ctrl+F8',
  I172: 'Java Debug tool window → Alt+5'
};

async function marker(page, line, selector, expected, duration = timeout) {
  await page.waitForFunction(({ line, selector, expected }) => {
    const workbench = document.getElementById('workbench.parts.editor');
    const row = Array.from(workbench?.querySelectorAll('.monaco-editor .view-line') ?? [])
      .find(element => element.textContent.replaceAll('\u00a0', ' ').includes(line));
    const code = row?.closest('.monaco-editor');
    const rect = row?.getBoundingClientRect();
    if (!rect || !rect.height) return false;
    const y = (rect.bottom + rect.top) / 2;
    const present = [...code.querySelectorAll(selector)].some(element => {
      const bounds = element.getBoundingClientRect();
      return bounds.top <= y && y < bounds.bottom;
    });
    return present === expected;
  }, { line, selector, expected }, { timeout: duration });
}

async function choose(page, shortcut) {
  await page.keyboard.press(shortcut);
  await picker(page).getByText(javaConfig, { exact: true }).first().click({ timeout });
  await picker(page).waitFor({ state: 'hidden', timeout });
}

async function exerciseLaunchDebug(page, step, recorded) {
  await openSqlFixture(page, greeter);
  await placeCursor(page, returnLine, 0);
  await page.keyboard.press('Control+F8');
  const added = await recorded('greeter-breakpoint-added');
  assert.equal(added.enabled, true);
  await page.keyboard.press('Control+F8');
  assert.deepEqual(await recorded('greeter-breakpoint-removed'), { line: added.line, enabled: false });
  step(proofLabels.I168, 'Toggled an ordinary breakpoint on the exact executable Greeter line and removed it with the same key.');

  await openSqlFixture(page, app);
  await placeCursor(page, mainLine, 0);
  await choose(page, 'Alt+Shift+F10');
  assert.equal((await recorded('run-output')).greeting, true);
  assert.equal((await recorded('run-ended')).terminated, true);
  step(proofLabels.I152, 'Selected the saved Java configuration through the shortcut, saw the JVM output, and waited for it to finish.');

  await placeCursor(page, mainLine, 0);
  await choose(page, 'Alt+Shift+F9');
  assert.equal((await recorded('debug-stopped')).reason, 'breakpoint');
  await selected(page, app).waitFor({ timeout: 30000 });
  await marker(page, mainLine, '.debug-top-stack-frame-line', true, 35000);
  step(proofLabels.I012, 'Selected the saved Java debug configuration and stopped at its actual JVM breakpoint.');

  await page.keyboard.press('Alt+5');
  await page.getByRole('button', { name: /^Breakpoints\b/iu }).first().waitFor({ timeout });
  step(proofLabels.I172, 'Opened the debug tool containing the installed application’s breakpoint list.');

  await openSqlFixture(page, greeter);
  await placeCursor(page, returnLine, 0);
  await page.keyboard.press('Alt+F9');
  await selected(page, greeter).waitFor({ timeout });
  await marker(page, returnLine, '.debug-top-stack-frame-line', true, 25000);
  step(proofLabels.I163, 'Stopped the Java JVM at the exact executable Greeter line selected after the caller was paused.');

  await page.keyboard.press('Control+F2');
  assert.equal((await recorded('debug-ended')).terminated, true);
  await page.locator('.debug-toolbar:visible').waitFor({ state: 'hidden', timeout });
  step(proofLabels.I154, 'Stopped the owned paused Java session and observed the exact termination event.');
}

module.exports = { exerciseLaunchDebug, proofLabels };
