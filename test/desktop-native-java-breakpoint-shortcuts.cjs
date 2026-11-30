'use strict';

const { setTimeout: delay } = require('node:timers/promises');

const editor = page => page.locator('[id="workbench.parts.editor"]');
const activeTab = (page, name) => editor(page).getByRole('tab', { name, selected: true }).first();
const sourceLines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const breakpointEditor = page => editor(page).locator('.breakpoint-widget:visible').first();

async function exerciseEditBreakpoint(page, step) {
  await activeTab(page, /\bApp\.java\b/).waitFor({ timeout: 10000 });
  const existing = sourceLines(page).filter({ hasText: 'greeter.greet' }).first();
  const expression = breakpointEditor(page).locator('.inputContainer .monaco-editor.focused');
  const open = async () => {
    await existing.click({ timeout: 10000 });
    await page.keyboard.press('Control+Shift+F8');
    await expression.waitFor({ timeout: 10000 });
  };
  await open();
  await page.keyboard.insertText('args != null');
  await expression.locator('.view-line').filter({ hasText: /args\s+!=\s+null/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Enter');
  await breakpointEditor(page).waitFor({ state: 'hidden', timeout: 10000 });
  await open();
  await expression.locator('.view-line').filter({ hasText: /args\s+!=\s+null/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await breakpointEditor(page).waitFor({ state: 'hidden', timeout: 10000 });
  step('Java breakpoint source → Ctrl+Shift+F8', 'Opened the existing App.java breakpoint, saved its condition, reopened it to read the saved value, and restored the original empty condition.');

  await sourceLines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+F8');
  const breakpoints = page.getByRole('button', { name: /^Breakpoints\b/i }).first();
  await breakpoints.waitFor({ timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('.breakpoint-widget') &&
    Boolean(document.activeElement?.closest('.pane')?.querySelector('.pane-header[aria-label*="Breakpoints" i]')),
  undefined, { timeout: 10000 });
  step('Java source without a line breakpoint → Ctrl+Shift+F8', 'Focused the global Breakpoints view when the current source line had no breakpoint.');
  await existing.click({ timeout: 10000 });
}

async function exerciseTemporaryBreakpoint(page, step) {
  const menu = page.locator('.menubar-menu-items-holder:visible').first();
  if (await menu.isVisible()) {
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden', timeout: 5000 });
  }
  await sourceLines(page).first().click({ timeout: 10000 });
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').first().fill('Greeter.java', { timeout: 10000 });
  await picker.getByText('Greeter.java', { exact: true }).first().click({ timeout: 10000 });
  await activeTab(page, /\bGreeter\.java\b/).waitFor({ timeout: 10000 });
  const target = sourceLines(page).filter({ hasText: /return\s+"Hello\s+"\s*\+\s*name/ }).first();
  await target.click({ timeout: 10000 });
  async function marker(visible) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const observed = await target.evaluateAll(nodes => nodes.some(line => [line, ...line.querySelectorAll('span')].some(node =>
        getComputedStyle(node, '::after').content.includes('One-shot breakpoint') ||
        getComputedStyle(node, '::before').content.includes('One-shot breakpoint') ||
        node.textContent.includes('One-shot breakpoint'))));
      if (observed === visible) return;
      await delay(100);
    }
    throw Error('The one-shot breakpoint decoration did not ' + (visible ? 'appear.' : 'clear.'));
  }
  await page.keyboard.press('Control+Alt+Shift+F8');
  await marker(true);
  await page.keyboard.press('Control+Alt+Shift+F8');
  await marker(false);
  await page.keyboard.press('Control+Alt+Shift+F8');
  await marker(true);
  await page.keyboard.press('F9');
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await target.evaluateAll(nodes => nodes.some(line => {
      const activeEditor = line.closest('.monaco-editor');
      if (!activeEditor) return false;
      const rect = line.getBoundingClientRect();
      const center = (rect.bottom + rect.top) / 2;
      return [...activeEditor.querySelectorAll('.debug-top-stack-frame-line')].some(highlight => {
        const bounds = highlight.getBoundingClientRect();
        return center >= bounds.top && center < bounds.bottom;
      });
    }))) {
      await marker(false);
      step('Paused Java editor → Ctrl+Alt+Shift+F8', 'Toggled a one-shot on/off/on at the real Greeter.java return line, continued the JVM to that exact line, and confirmed the marker cleared while the JVM stayed paused.');
      return;
    }
    await delay(100);
  }
  throw Error('The one-shot line did not become the actual Java stack frame.');
}

module.exports = { exerciseEditBreakpoint, exerciseTemporaryBreakpoint };
