'use strict';

const fs = require('node:fs');
const path = require('node:path');

const sqlFixture = 'declaration-shortcut.sql';
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const activeTab = (page, name) => editor(page).getByRole('tab', { name, selected: true }).first();
const peek = page => editor(page).locator('.reference-zone-widget:visible');

function seedDeclarationUsageFixture(project) {
  fs.writeFileSync(path.join(project, sqlFixture),
    'SELECT value_text FROM transaction_probe;\nSELECT value_text FROM transaction_probe WHERE id > 0;\n', { flag: 'wx' });
}

async function placeCursor(page, text, beforeName) {
  const point = await lines(page).filter({ hasText: text }).first().evaluate((line, { text, beforeName }) => {
    const start = line.textContent.indexOf(text);
    if (start === -1) throw Error('Keyboard fixture was not rendered.');
    let offset = start + beforeName + 1;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (offset < node.textContent.length) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const rect = range.getBoundingClientRect();
        return { x: rect.x + rect.width / 4, y: rect.y + rect.height / 2 };
      }
      offset -= node.textContent.length;
    }
    throw Error('Keyboard fixture symbol was not rendered.');
  }, { text, beforeName });
  await page.mouse.click(point.x, point.y);
}

async function takeUsage(page, usage, tab) {
  const result = peek(page).locator('.ref-tree .monaco-list-row').filter({ hasText: usage }).first();
  await result.waitFor({ timeout: 30000 });
  await result.dblclick({ timeout: 10000 });
  await activeTab(page, tab).waitFor({ timeout: 10000 });
  await peek(page).waitFor({ state: 'hidden', timeout: 10000 });
}

async function exerciseJavaDeclarationUsages(page, step) {
  await activeTab(page, /^App\.java$/).waitFor({ timeout: 10000 });
  await placeCursor(page, 'greeter.greet', 'greeter.'.length);
  await page.keyboard.press('Control+b');
  await activeTab(page, /^Greeter\.java$/).waitFor({ timeout: 20000 });
  await lines(page).filter({ hasText: 'String greet(String name)' }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+b');
  await takeUsage(page, 'greeter.greet', /^App\.java$/);
  step('Java editor → Ctrl+B', 'Opened the Greeter.greet declaration with Ctrl+B, then used the same key to find and reopen its App.java call.');
}

async function exerciseSqlDeclarationUsages(page, step) {
  await page.keyboard.press('Control+Shift+n');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText(sqlFixture);
  await picker.getByText(sqlFixture, { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  const origin = /^declaration-shortcut\.sql$/;
  const definition = /transaction_probe\.table\.sql/;
  await activeTab(page, origin).waitFor({ timeout: 10000 });

  await placeCursor(page, 'FROM transaction_probe', 'FROM '.length);
  await page.keyboard.press('Control+b');
  await activeTab(page, definition).waitFor({ timeout: 20000 });
  await lines(page).filter({ hasText: /CREATE\s+TABLE.*transaction_probe/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+b');
  await takeUsage(page, 'transaction_probe WHERE', origin);

  await placeCursor(page, 'SELECT value_text', 'SELECT '.length);
  await page.keyboard.press('Control+b');
  await activeTab(page, definition).waitFor({ timeout: 20000 });
  await page.keyboard.press('Control+b');
  await takeUsage(page, 'value_text FROM', origin);
  step('SQL editor → Ctrl+B', 'Opened the live table and column definitions, then used Ctrl+B at each DDL declaration to reopen its workspace SQL uses.');
}

module.exports = { seedDeclarationUsageFixture, exerciseJavaDeclarationUsages, exerciseSqlDeclarationUsages };
