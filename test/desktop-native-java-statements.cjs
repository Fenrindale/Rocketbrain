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
  '    void earlierDeclaration() {}',
  '    /** This Javadoc moves with the later declaration. */',
  '    void laterDeclaration() {}',
  '}',
  '',
  'interface StatementCompletionContract {',
  '    void methodContract(); // retain this API comment',
  '}',
  '',
  '@interface StatementElementMeta { String owner(); boolean flag(); }',
  '@StatementElementMeta(/* owner comment */ owner = "proof", /* flag comment */ flag = true)',
  'record StatementElements(String firstComponent, /* second component */ String secondComponent) {}',
  ''
];

const area = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => area(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const status = page => page.locator('[id="workbench.parts.statusbar"]');
const editorHasFocus = page => area(page).locator('.monaco-editor.focused:visible').first();

function seedJavaStatementsFixture(project) {
  fs.writeFileSync(path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain', file), source.join('\n'), { flag: 'wx' });
}

async function openSource(page) {
  const app = lines(page).filter({ hasText: /\bclass App\b/ }).first();
  const tab = area(page).getByRole('tab', { selected: true }).first();
  if (await app.isVisible()) await app.click({ timeout: 10000 });
  else if (await tab.isVisible() && !await editorHasFocus(page).isVisible()) await tab.click({ timeout: 10000 });
  await editorHasFocus(page).waitFor({ timeout: 10000 });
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
  if (!await editorHasFocus(page).isVisible()) {
    await area(page).getByRole('tab', { name: /^StatementShortcutFixture\.java\b/, selected: true }).first().click({ timeout: 10000 });
  }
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
  await page.keyboard.press('Control+s');
  await goTo(page, 'String value =', line => line.indexOf('typedCandidate'));
  for (let i = 0; i < 'typedCandidate'.length; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.insertText('typedCan');
  await lines(page).filter({ hasText: /String\s+value\s*=\s*typedCan;/ }).first().waitFor({ timeout: 10000 });
  const suggestions = area(page).locator('.monaco-editor .suggest-widget.visible:visible').first();
  await suggestions.locator('.monaco-list-row').filter({ hasText: 'typedCandidate' }).first().waitFor({ timeout: 12000 });
  const diagnostic = page.locator('.notifications-toasts .notification-toast-container:visible')
    .filter({ hasText: /Rocketbrain Java:|No visible local values match/ }).first();
  await diagnostic.waitFor({ state: 'hidden', timeout: 5000 });
  await page.keyboard.press('Control+Shift+Space');
  await suggestions.waitFor({ state: 'hidden', timeout: 10000 });
  const expected = picker(page).getByText('Complete java.lang.String', { exact: true }).first();
  await expected.or(diagnostic).first().waitFor({ timeout: 30000 });
  if (!(await expected.isVisible())) throw Error('Expected Java completion did not open: ' + await diagnostic.textContent());
  await picker(page).getByText('typedCandidate', { exact: true }).first().click({ timeout: 10000 });
  await lines(page).filter({ hasText: /String\s+value\s*=\s*typedCandidate/ }).first().waitFor({ timeout: 30000 });
  step('Java editor → Ctrl+Shift+Space', 'Replaced the open basic suggestions with the expected-type picker and inserted the Javac-verified local String.');

  await goTo(page, '"statementSecond"', line => line.indexOf('statementSecond'));
  await page.keyboard.press('Control+Shift+ArrowUp');
  await waitForOrder(page, 'statementSecond', 'statementFirst', 'second statement description');
  await status(page).getByText(/^Ln 7, Col /).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+z');
  await waitForOrder(page, 'statementFirst', 'statementSecond');
  await goTo(page, '"statementFirst"', line => line.indexOf('statementFirst'));
  await page.keyboard.press('Control+Shift+ArrowDown');
  await waitForOrder(page, 'statementSecond', 'statementFirst', 'second statement description');
  await page.keyboard.press('Control+z');
  await waitForOrder(page, 'statementFirst', 'statementSecond');
  step('Java editor → Ctrl+Shift+Up and Ctrl+Shift+Down', 'Moved and restored the complete multiline sibling statement, retaining its leading comment.');

  await goTo(page, 'pair("elementFirst"', line => line.indexOf('elementFirst'));
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await lines(page).filter({ hasText: /elementSecond.*elementFirst/ }).first().waitFor({ timeout: 25000 });
  const movedLine = source.find(line => line.includes('pair("elementFirst"'))
    .replace('"elementFirst", "elementSecond"', '"elementSecond", "elementFirst"');
  await status(page).getByText(`Ln 16, Col ${movedLine.indexOf('elementFirst') + 1}`, { exact: true }).first().waitFor({ timeout: 10000 });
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

  await goTo(page, 'laterDeclaration()', line => line.indexOf('laterDeclaration'), 1);
  await page.keyboard.press('Control+Shift+ArrowUp');
  await waitForOrder(page, 'laterDeclaration()', 'earlierDeclaration()', 'Javadoc moves with the later declaration');
  step('Java declaration → Ctrl+Shift+Up', 'Moved a method declaration above its sibling with its Javadoc.');

  await page.keyboard.press('Control+Shift+ArrowDown');
  await waitForOrder(page, 'earlierDeclaration()', 'laterDeclaration()');
  await waitForOrder(page, 'Javadoc moves with the later declaration', 'laterDeclaration()', 'earlierDeclaration()');
  step('Java declaration → Ctrl+Shift+Down', 'Restored the previous method order from the moved caret with its Javadoc.');

  await goTo(page, 'methodContract()', line => line.indexOf(';') + 1, 1);
  await page.keyboard.press('Backspace');
  await lines(page).filter({ hasText: /methodContract\(\)\s*\/\/\s*retain this API comment/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+Enter');
  await lines(page).filter({ hasText: /methodContract\(\);\s*\/\/\s*retain this API comment/ }).first().waitFor({ timeout: 25000 });
  await page.keyboard.press('Control+s');
  step('Java interface declaration → Ctrl+Shift+Enter', 'Completed the interface method terminator before its inline comment.');

  await goTo(page, '@StatementElementMeta(', line => line.indexOf('flag ='), 2);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await lines(page).filter({ hasText: /\/\* flag comment \*\/ flag = true, \/\* owner comment \*\/ owner = "proof"/u })
    .first().waitFor({ timeout: 25000 });
  step('Java annotation element → Ctrl+Alt+Shift+Left', 'Swapped the named annotation attribute to the left and kept both attributes’ comments.');
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await lines(page).filter({ hasText: /\/\* owner comment \*\/ owner = "proof", \/\* flag comment \*\/ flag = true/u })
    .first().waitFor({ timeout: 25000 });

  await goTo(page, 'record StatementElements(', line => line.indexOf('firstComponent'), 2);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await lines(page).filter({ hasText: /\/\* second component \*\/ String secondComponent, String firstComponent/u })
    .first().waitFor({ timeout: 25000 });
  step('Java record component → Ctrl+Alt+Shift+Right', 'Moved the selected record component to the right and kept the sibling’s comment attached.');
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await lines(page).filter({ hasText: /String firstComponent, \/\* second component \*\/ String secondComponent/u })
    .first().waitFor({ timeout: 25000 });
  await page.keyboard.press('Control+s');
}

module.exports = { seedJavaStatementsFixture, exerciseJavaStatements };
