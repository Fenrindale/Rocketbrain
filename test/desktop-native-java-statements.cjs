'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = 'StatementShortcutFixture.java';
const source = [
  'package dev.rocketbrain;',
  '',
  'final class StatementShortcutFixture {',
  '    void move() {',
  '        mark("statementFirst"); // first statement comment',
  '',
  '        // second statement description',
  '        mark(',
  '            "statementSecond"',
  '        );',
  '    }',
  '    void complete() {',
  '        mark("statementToComplete"); // keep this comment',
  '    }',
  '    void swap() {',
  '        pair("elementFirst", "elementSecond");',
  '    }',
  '    String expected() {',
  '        String typedCandidate = "ready";',
  '        String value = typedCandidate;',
  '        return value;',
  '    }',
  '    private void mark(String flag) {}',
  '    private void pair(String first, String second) {}',
  '}',
  ''
];

const area = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => area(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const status = page => page.locator('[id="workbench.parts.statusbar"]');

function seedJavaStatementsFixture(project) {
  fs.writeFileSync(path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain', file), source.join('\n'), { flag: 'wx' });
}

async function openSource(page) {
  const line = lines(page).first();
  if (await line.isVisible()) await line.click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(file, { timeout: 10000 });
  await picker(page).getByText(file, { exact: true }).first().click({ timeout: 15000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await area(page).getByRole('tab', { name: /^StatementShortcutFixture\.java\b/, selected: true }).first().waitFor({ timeout: 10000 });
}

async function goTo(page, rawLine, offset, shift = 0) {
  const row = source.findIndex(line => line.includes(rawLine));
  assert.ok(row >= 0, rawLine);
  const column = offset(source[row]) + 1;
  assert.ok(column > 0, rawLine);
  const target = row + 1 + shift;
  await lines(page).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(`${target}:${column}`);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await status(page).getByText(`Ln ${target}, Col ${column}`, { exact: true }).first().waitFor({ timeout: 10000 });
}

async function waitForOrder(page, first, second, preceding) {
  await page.waitForFunction(({ first, second, preceding }) => {
    const view = document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused .view-lines');
    const text = [...(view?.querySelectorAll('.view-line') || [])].map(line => line.textContent).join('\n');
    const start = text.indexOf(first);
    return start > -1 && text.indexOf(second, start + first.length) > start &&
      (!preceding || text.indexOf(preceding) >= 0 && text.indexOf(preceding) < start);
  }, { first, second, preceding }, { timeout: 25000 });
}

async function exerciseJavaStatements(page, step) {
  await openSource(page);
  await goTo(page, 'String value =', line => line.indexOf('typedCandidate'));
  for (let i = 0; i < 'typedCandidate'.length; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.insertText('typedCan');
  await lines(page).filter({ hasText: /String\s+value\s*=\s*typedCan;/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+Space');
  await picker(page).getByText('Complete java.lang.String', { exact: true }).first().waitFor({ timeout: 30000 });
  await picker(page).getByText('typedCandidate', { exact: true }).first().click({ timeout: 10000 });
  await lines(page).filter({ hasText: /String\s+value\s*=\s*typedCandidate/ }).first().waitFor({ timeout: 30000 });
  step('Java editor → Ctrl+Shift+Space', 'Selected a Javac-verified local String from the expected-type picker and replaced the unfinished prefix.');

  await goTo(page, '"statementSecond"', line => line.indexOf('statementSecond'));
  await page.keyboard.press('Control+Shift+ArrowUp');
  await waitForOrder(page, 'statementSecond', 'statementFirst', 'second statement description');
  await page.keyboard.press('Control+Shift+ArrowDown');
  await waitForOrder(page, 'statementFirst', 'statementSecond');
  step('Java editor → Ctrl+Shift+Up and Ctrl+Shift+Down', 'Moved and restored the complete multiline sibling statement, retaining its leading comment.');

  await goTo(page, 'pair("elementFirst"', line => line.indexOf('elementFirst'));
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await lines(page).filter({ hasText: /elementSecond.*elementFirst/ }).first().waitFor({ timeout: 25000 });
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await lines(page).filter({ hasText: /elementFirst.*elementSecond/ }).first().waitFor({ timeout: 25000 });
  step('Java editor → Ctrl+Alt+Shift+Left and Ctrl+Alt+Shift+Right', 'Moved the selected Java call argument right and left with its caret.');

  await goTo(page, 'statementToComplete', line => line.indexOf(';') + 1);
  await page.keyboard.press('Backspace');
  await lines(page).filter({ hasText: /statementToComplete"\)\s*\/\/\s*keep this comment/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+Enter');
  await lines(page).filter({ hasText: /statementToComplete"\);\s*\/\/\s*keep this comment/ }).first().waitFor({ timeout: 25000 });
  await status(page).getByText('Ln 14, Col 9', { exact: true }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+s');
  step('Java editor → Ctrl+Shift+Enter', 'Completed the missing semicolon before the comment and moved the caret onto the indented next line.');
}

module.exports = { seedJavaStatementsFixture, exerciseJavaStatements };
