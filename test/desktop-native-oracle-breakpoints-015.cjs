'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');
const { pick } = require('./desktop-native-db-run-configurations.cjs');

const filename = 'oracle-breakpoint-015.sql';
const executable = 'NULL;';
const enabled = 'One-shot breakpoint';
const disabled = 'Disabled one-shot breakpoint';

function seedOracleBreakpointFixture(project) {
  const source = ['PROCEDURE RB_NATIVE_BREAKPOINT IS', 'BEGIN', '  ' + executable, 'END;', ''].join('\r\n');
  fs.writeFileSync(path.join(project, filename), source, { flag: 'wx' });
}

async function exerciseOraclePrelaunchBreakpoints(page, step) {
  await openSqlFixture(page, filename);
  const line = page.locator('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line:visible')
    .filter({ hasText: executable }).first();
  const atBreakpoint = () => placeCursor(page, executable, 0);
  async function marker(label, expected) {
    const deadline = Date.now() + 10_000;
    do {
      const visible = await line.evaluateAll((nodes, text) => nodes.some(node =>
        [node, ...node.querySelectorAll('span')].some(span =>
          getComputedStyle(span, '::after').content.includes(text) ||
          getComputedStyle(span, '::before').content.includes(text) || span.textContent.includes(text))), label);
      if (visible === expected) return;
      await delay(100);
    } while (Date.now() < deadline);
    throw Error('The Oracle breakpoint marker should be ' + (expected ? 'visible' : 'absent') + ': ' + label);
  }

  await atBreakpoint();
  await page.keyboard.press('Control+Alt+Shift+F8');
  await marker(enabled, true);
  await page.keyboard.press('Control+Alt+Shift+F8');
  await marker(enabled, false);
  await page.keyboard.press('Control+Alt+Shift+F8');
  await marker(enabled, true);
  step('Saved Oracle procedure before launch → Ctrl+Alt+Shift+F8',
    'Reserved an exact line, toggled it off, then reserved it again without connecting to Oracle.');

  const title = 'Oracle Breakpoint · Line 3';
  await page.keyboard.press('Control+Shift+F8');
  await pick(page, title, 'Disable Breakpoint');
  await marker(disabled, true);
  await marker(enabled, false);
  await atBreakpoint();
  await page.keyboard.press('Control+Shift+F8');
  await pick(page, title, 'Enable Breakpoint');
  await marker(enabled, true);
  await marker(disabled, false);
  await atBreakpoint();
  await page.keyboard.press('Control+Shift+F8');
  await pick(page, title, 'Remove One-shot Breakpoint');
  await marker(enabled, false);
  step('Reserved Oracle breakpoint → Ctrl+Shift+F8',
    'Disabled, re-enabled and removed the same line reservation through the installed editor.');
}

module.exports = { seedOracleBreakpointFixture, exerciseOraclePrelaunchBreakpoints };
