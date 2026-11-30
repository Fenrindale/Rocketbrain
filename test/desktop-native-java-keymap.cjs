'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const activeTab = (page, name) => editor(page).getByRole('tab', { name, selected: true });

function seedJavaKeymapFixture(project) {
  const folder = path.join(project, 'src', 'test', 'java', 'dev', 'rocketbrain');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'AppTest.java'), [
    'package dev.rocketbrain;',
    '',
    'final class AppTest {',
    '    App subject() { return new App(); }',
    '}', ''
  ].join('\n'), { flag: 'wx' });
}

async function exerciseTestNavigation(page, step) {
  await lines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+t');
  await activeTab(page, /AppTest\.java/).waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: /class\s+AppTest\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+t');
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 15000 });
  step('Java source and test editor → Ctrl+Shift+T', 'App.java opened its Maven test source AppTest.java, and the same key returned to App.java');
}

async function exerciseJavaExistingKeys(page, step) {
  await lines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Alt+Insert');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Generate Java Members · App', { exact: true }).waitFor({ timeout: 12000 });
  await picker.getByText('Constructor', { exact: true }).first().waitFor({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java editor → Alt+Insert', 'Opened Generate Java Members for App and offered a constructor');

  await lines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+F8');
  const breakpoints = page.locator('.pane-header:visible').getByText('Breakpoints', { exact: true }).first();
  await breakpoints.waitFor({ timeout: 12000 });
  const pane = breakpoints.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " pane ")][1]');
  await pane.getByText('App.java', { exact: true }).first().waitFor({ timeout: 10000 });
  step('Java workspace → Ctrl+Shift+F8', 'Opened the Breakpoints tool window with the App.java breakpoint');
}

async function evaluationFrame(page) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      const heading = frame.getByRole('heading', { name: 'Evaluate Expression', exact: true });
      if (await heading.isVisible().catch(() => false)) return frame;
    }
    await delay(100);
  }
  throw Error('Alt+F8 did not open the expression evaluation view.');
}

async function exerciseJavaEvaluate(page, step) {
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Alt+F8');
  const frame = await evaluationFrame(page);
  const input = frame.getByRole('textbox', { name: 'Expression', exact: true });
  await input.fill('args.length + 7', { timeout: 10000 });
  await input.press('Enter');
  const result = frame.locator('#evaluation-result');
  await result.waitFor({ timeout: 14000 });
  assert.equal((await result.textContent()).trim(), '7');
  await input.fill('rocketbrainMissingLocal + 1');
  await input.press('Enter');
  const error = frame.locator('#evaluation-error');
  await error.filter({ hasText: /cannot|error|resolve|invalid|unknown/i }).waitFor({ timeout: 12000 });
  step('Paused Java editor → Alt+F8, Enter', 'Evaluated args.length + 7 to 7 in the actual App.main frame and showed a Java error for an unknown local');

  const evaluation = activeTab(page, /Evaluate Expression/);
  await evaluation.hover();
  await evaluation.locator('.tab-actions .action-label[aria-label*="Close"]').first().click({ timeout: 12000 });
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
}

module.exports = { seedJavaKeymapFixture, exerciseTestNavigation, exerciseJavaExistingKeys, exerciseJavaEvaluate };
