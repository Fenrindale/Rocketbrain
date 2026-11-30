'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const panel = page => page.locator('[id="workbench.parts.panel"]');
const editor = page => page.locator('[id="workbench.parts.editor"]');

async function runToolFrame(page, kind) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (frame.url().startsWith('vscode-webview://') &&
          await frame.locator(`main[data-run-tool="${kind}"]`).isVisible().catch(() => false)) return frame;
    }
    await delay(75);
  }
  throw Error(`The Java ${kind} tool window did not open.`);
}

async function exerciseJavaRunToolKeys(page, step) {
  const focusEditor = () => editor(page).locator('.monaco-editor .view-lines .view-line:visible').first().click({ timeout: 10000 });
  await focusEditor();
  await page.keyboard.press('Alt+Digit4');
  const run = await runToolFrame(page, 'run');
  await run.getByRole('status').filter({ hasText: /Desktop smoke · Java App · Finished/ }).waitFor({ timeout: 12000 });
  await run.locator('#session-output').filter({ hasText: 'Hello Rocketbrain' }).waitFor({ timeout: 12000 });
  assert.equal(await run.getByRole('button', { name: 'Stop session' }).isDisabled(), true);
  assert.equal(await run.getByRole('button', { name: 'Rerun' }).isEnabled(), true);
  await panel(page).waitFor({ timeout: 10000 });
  step('Java tool windows → Alt+4', 'Opened Run at the bottom and found the completed fixture JVM session and its application output.');

  await focusEditor();
  await page.keyboard.press('Alt+Digit8');
  const services = await runToolFrame(page, 'services');
  await services.getByRole('option', { name: /Desktop smoke · Java App · dev\.rocketbrain\.App/ }).waitFor({ timeout: 12000 });
  await services.getByRole('option', { name: /Desktop smoke · Java App · Finished/ }).waitFor({ timeout: 12000 });
  await services.locator('#session-output').filter({ hasText: 'Hello Rocketbrain' }).waitFor({ timeout: 12000 });
  await services.getByRole('heading', { name: 'Background tasks' }).waitFor({ timeout: 10000 });
  assert.equal(await services.getByRole('button', { name: 'Run', exact: true }).isEnabled(), true);
  assert.equal(await services.getByRole('button', { name: 'Debug', exact: true }).isEnabled(), true);
  await panel(page).waitFor({ timeout: 10000 });
  step('Java tool windows → Alt+8', 'Opened Services at the bottom and found the saved launch configuration and the matching real JVM session.');

  await focusEditor();
  await page.keyboard.press('Alt+Digit4');
  await runToolFrame(page, 'run');
  await focusEditor();
}

module.exports = { exerciseJavaRunToolKeys, runToolFrame };
