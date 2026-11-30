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
  const source = path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain');
  fs.writeFileSync(path.join(source, 'ShortcutParent.java'), [
    'package dev.rocketbrain;', '', 'class ShortcutParent {',
    '    String shortcutLabel() { return "parent"; }', '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(source, 'ShortcutChild.java'), [
    'package dev.rocketbrain;', '', 'final class ShortcutChild extends ShortcutParent {',
    '    @Override String shortcutLabel() { return "child"; }', '}', ''
  ].join('\n'), { flag: 'wx' });
}

function seedJavaSmartStepFixture(project) {
  const source = path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain');
  fs.writeFileSync(path.join(source, 'ShortcutCallSites.java'), [
    'package dev.rocketbrain;', '', 'final class ShortcutCallSites {',
    '    static String choose(int ignored) {',
    '        return ""; // INTEGER_CALL',
    '    }',
    '    static String choose(String value) {',
    '        String selected = value; // TARGETED_STRING_CALL',
    '        String skipped = ForceStepCalls.enter(selected); // NORMAL_SKIP_GATE',
    '        String forced = ForceStepCalls.enter(skipped); // FORCE_CALL_GATE',
    '        String checked = ForceStepCalls.enter(forced); // AFTER_FORCE_GATE',
    '        return checked; // STILL_FILTERED',
    '    }',
    '    static String join(String first, String second) { return first + second; }',
    '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(source, 'ForceStepCalls.java'), [
    'package dev.rocketbrain;', '', 'final class ForceStepCalls {',
    '    static String enter(String value) {',
    '        return value; // FORCE_STEP_BODY',
    '    }', '}', ''
  ].join('\n'), { flag: 'wx' });
  const app = path.join(source, 'App.java');
  const ordinaryCall = 'greeter.greet("Rocketbrain")';
  const nestedCall = 'greeter.greet(ShortcutCallSites.join(ShortcutCallSites.choose(4), ShortcutCallSites.choose("Rocketbrain")))';
  const text = fs.readFileSync(app, 'utf8');
  assert.equal(text.split(ordinaryCall).length, 2, 'The fixture needs one stable source breakpoint call.');
  fs.writeFileSync(app, text.replace(ordinaryCall, nestedCall));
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

  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+Shift+t');
  await picker.getByText('Refactor Java selection', { exact: true }).waitFor({ timeout: 12000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java editor → Ctrl+Alt+Shift+T', 'Opened the Java refactoring picker for the current source');

  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText('ShortcutChild.java');
  await picker.getByText('ShortcutChild.java', { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await activeTab(page, /ShortcutChild\.java/).waitFor({ timeout: 10000 });
  const method = lines(page).filter({ hasText: 'shortcutLabel' }).first();
  const menu = page.locator('.menubar-menu-button.open:visible').first();
  if (await menu.isVisible()) await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden', timeout: 5000 });
  await method.scrollIntoViewIfNeeded();
  const caret = await method.evaluate(line => {
    let offset = line.textContent.indexOf('shortcutLabel') + 4;
    const column = offset + 1;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (offset < node.textContent.length) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const bounds = range.getBoundingClientRect();
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, column };
      }
      offset -= node.textContent.length;
    }
    throw Error('The overriding shortcutLabel method was not rendered in the Java editor.');
  });
  await page.mouse.click(caret.x, caret.y);
  const cursor = page.locator('[id="workbench.parts.statusbar"]').getByText(
    new RegExp(`^Ln 4, Col (${caret.column}|${caret.column + 1})$`));
  await cursor.waitFor({ timeout: 5000 });
  await editor(page).locator('.monaco-editor.focused:visible').first().waitFor({ timeout: 5000 });
  await page.keyboard.press('Control+u');
  await activeTab(page, /ShortcutParent\.java/).waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: 'shortcutLabel' }).first().waitFor({ timeout: 10000 });
  step('Java override → Ctrl+U', 'Navigated from ShortcutChild.shortcutLabel to ShortcutParent.shortcutLabel');

  await editor(page).getByRole('tab', { name: /\bApp\.java/ }).click({ timeout: 10000 });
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

async function exerciseJavaSmartStep(page, step) {
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Shift+F7');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Step Into a Java Call', { exact: true }).waitFor({ timeout: 12000 });
  await picker.getByText(/choose\(4\)$/).first().waitFor({ timeout: 8000 });
  await picker.locator('input').fill('choose("Rocketbrain")');
  await picker.locator('.monaco-list-row.focused').getByText(/choose\("Rocketbrain"\)$/).waitFor({ timeout: 8000 });
  await page.keyboard.press('Enter');
  await activeTab(page, /ShortcutCallSites\.java/).waitFor({ timeout: 15000 });
  await stoppedLine(page, 'TARGETED_STRING_CALL');
  step('Paused Java editor → Shift+F7', 'Selected the nested choose(String) call and stopped inside its body.');
}

async function stoppedLine(page, marker) {
  const candidates = lines(page).filter({ hasText: marker });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const found = await candidates.evaluateAll(nodes => nodes.find(line => {
      const bounds = line.getBoundingClientRect();
      const center = (bounds.top + bounds.bottom) / 2;
      return [...line.closest('.monaco-editor').querySelectorAll('.debug-top-stack-frame-line')].some(mark => {
        const background = mark.getBoundingClientRect();
        return center >= background.top && center < background.bottom;
      });
    })?.textContent);
    if (found) return found;
    await delay(100);
  }
  throw Error(`The Java debugger did not stop at ${marker}.`);
}

async function exerciseJavaForceStep(page, step) {
  await page.keyboard.press('F8');
  await stoppedLine(page, 'NORMAL_SKIP_GATE');
  await page.keyboard.press('F7');
  await stoppedLine(page, 'FORCE_CALL_GATE');
  await page.keyboard.press('Alt+Shift+F7');
  await activeTab(page, /ForceStepCalls\.java/).waitFor({ timeout: 15000 });
  await stoppedLine(page, 'FORCE_STEP_BODY');
  await page.keyboard.press('Shift+F8');
  await activeTab(page, /ShortcutCallSites\.java/).waitFor({ timeout: 15000 });
  const returned = await stoppedLine(page, /FORCE_CALL_GATE|AFTER_FORCE_GATE/);
  if (returned.includes('FORCE_CALL_GATE')) await page.keyboard.press('F8');
  await stoppedLine(page, 'AFTER_FORCE_GATE');
  await page.keyboard.press('F7');
  await stoppedLine(page, 'STILL_FILTERED');
  step('Paused Java editor → Alt+Shift+F7', 'Entered the filtered Java class for one step and verified F7 skipped it before and after.');
}

module.exports = { seedJavaKeymapFixture, seedJavaSmartStepFixture, exerciseTestNavigation,
  exerciseJavaExistingKeys, exerciseJavaEvaluate, exerciseJavaSmartStep, exerciseJavaForceStep };
