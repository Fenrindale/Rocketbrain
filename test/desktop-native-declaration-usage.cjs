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

const routineName = 'rb_keymap_routine';
const procedureCall = 'CALL ' + routineName + '(7)';
const functionPrefix = 'SELECT rocketbrain_fixture.';
const functionCall = functionPrefix + routineName + '(7)';

function seedRoutineUsageFixture(project) {
  fs.appendFileSync(path.join(project, sqlFixture), procedureCall + ';\n' + functionCall + ';\n');
}

async function seedRoutineDatabase(connection) {
  await connection.query('CREATE PROCEDURE ' + routineName + '(IN value_number INT) SELECT value_number');
  await connection.query('CREATE FUNCTION ' + routineName +
    '(value_number INT) RETURNS INT DETERMINISTIC NO SQL RETURN value_number + 1');
}

async function placeCursor(page, text, beforeName) {
  const point = await lines(page).filter({ hasText: text }).first().evaluate((line, { text, beforeName }) => {
    const start = line.textContent.replaceAll('\u00a0', ' ').indexOf(text);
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

async function takeUsage(page, usage, tab, line, column) {
  const result = peek(page).locator('.ref-tree .monaco-list-row').filter({ hasText: usage }).first();
  await result.waitFor({ timeout: 30000 });
  await result.dblclick({ timeout: 10000 });
  await activeTab(page, tab).waitFor({ timeout: 10000 });
  const position = page.locator('[id="workbench.parts.statusbar"]')
    .getByText(`Ln ${line}, Col ${column}`, { exact: true });
  await position.waitFor({ timeout: 10000 });
  if (await peek(page).isVisible()) {
    await peek(page).locator('.head .action-label.codicon-close').click({ timeout: 10000 });
  }
  await peek(page).waitFor({ state: 'hidden', timeout: 10000 });
  await activeTab(page, tab).waitFor({ timeout: 10000 });
  await position.waitFor({ timeout: 10000 });
}

async function openLiveDefinition(page, origin, symbol, prefixLength, destination) {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (await activeTab(page, destination).isVisible()) return;
    await activeTab(page, origin).waitFor({ timeout: 10000 });
    await placeCursor(page, symbol, prefixLength);
    await page.keyboard.press('Control+b');
    try {
      await activeTab(page, destination).waitFor({ timeout: 4000 });
      return;
    } catch (error) {
      if (error.name !== 'TimeoutError' || await peek(page).isVisible() || attempt === 3) throw error;
    }
  }
}

async function exerciseJavaDeclarationUsages(page, step) {
  await activeTab(page, /\bApp\.java\b/).waitFor({ timeout: 10000 });
  await placeCursor(page, 'greeter.greet', 'greeter.'.length);
  await page.keyboard.press('Control+b');
  await activeTab(page, /\bGreeter\.java\b/).waitFor({ timeout: 20000 });
  await lines(page).filter({ hasText: 'String greet(String name)' }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+b');
  await takeUsage(page, 'greeter.greet', /\bApp\.java\b/, 6, 36);
  step('Java editor → Ctrl+B', 'Opened the Greeter.greet declaration with Ctrl+B, then used the same key to find and reopen its App.java call.');
}

async function exerciseSqlDeclarationUsages(page, step) {
  const databaseStatus = page.locator('[id="workbench.parts.statusbar"] .statusbar-item').filter({ hasText: /Rocketbrain ·/ });
  await databaseStatus.locator('.codicon-database:visible').first().waitFor({ timeout: 15000 });
  await page.keyboard.press('Control+Shift+n');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText(sqlFixture);
  await picker.getByText(sqlFixture, { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  const origin = /\bdeclaration-shortcut\.sql\b/;
  const definition = /transaction_probe\.table\.sql/;
  await activeTab(page, origin).waitFor({ timeout: 10000 });

  await openLiveDefinition(page, origin, 'FROM transaction_probe', 'FROM '.length, definition);
  await lines(page).filter({ hasText: /CREATE\s+TABLE.*transaction_probe/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+b');
  await takeUsage(page, 'transaction_probe WHERE', origin, 2, 24);

  await openLiveDefinition(page, origin, 'SELECT value_text', 'SELECT '.length, definition);
  await page.keyboard.press('Control+b');
  await takeUsage(page, 'value_text FROM', origin, 1, 8);
  step('SQL editor → Ctrl+B', 'Opened the live table and column definitions, then used Ctrl+B at each DDL declaration to reopen its workspace SQL uses.');
}

async function exerciseSqlRoutineUsages(page, step) {
  const origin = /\bdeclaration-shortcut\.sql\b/;
  const cases = [
    { call: procedureCall, prefix: 'CALL ', kind: 'procedure', row: 3 },
    { call: functionCall, prefix: functionPrefix, kind: 'function', row: 4 }
  ];
  for (const { call, prefix, kind, row } of cases) {
    const definition = new RegExp(routineName + '\\.' + kind + '\\.sql');
    await openLiveDefinition(page, origin, call, prefix.length, definition);
    await lines(page).filter({ hasText: new RegExp('\\b' + kind + '\\s+.*' + routineName, 'i') }).first()
      .waitFor({ timeout: 10000 });
    await page.keyboard.press('Control+b');
    await takeUsage(page, call, origin, row, prefix.length + 1);
  }
  step('SQL routine calls → Ctrl+B', 'Opened separate live definitions for a procedure and function with the same name, then returned to the exact CALL or qualified SELECT usage by Ctrl+B.');
}

module.exports = { seedDeclarationUsageFixture, seedRoutineUsageFixture, seedRoutineDatabase, exerciseJavaDeclarationUsages,
  exerciseSqlDeclarationUsages, exerciseSqlRoutineUsages, placeCursor };
