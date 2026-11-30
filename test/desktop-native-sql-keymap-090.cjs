'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const routinesFile = 'sql-routine-keys-090.sql';
const statementFile = 'sql-statement-keys-090.sql';
const completionFile = 'sql-completion-keys-090.sql';
const firstProjection = '81 AS first_keymap_090';
const secondProjection = '82 AS second_keymap_090';
const secondStatement = 'SELECT 91 AS third_keymap_090;';
const completionText = 'SELECT ABS(17';
const routinesText = [
  "SELECT 'CREATE PROCEDURE ignored_090() SELECT 0';",
  'DELIMITER $$',
  'CREATE PROCEDURE first_keymap_090()',
  'BEGIN',
  '  SELECT 1;',
  'END$$',
  'CREATE FUNCTION second_keymap_090() RETURNS INT',
  'RETURN 2$$',
  'DELIMITER ;',
  ''
].join('\n');
const statementText = `SELECT ${firstProjection},\n  ${secondProjection};\n\n${secondStatement}\n`;

const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const status = page => page.locator('[id="workbench.parts.statusbar"]');

function seedSqlKeymap090(project) {
  for (const [name, text] of [[routinesFile, routinesText], [statementFile, statementText], [completionFile, completionText]]) {
    fs.writeFileSync(path.join(project, name), text, { flag: 'wx' });
  }
}

async function openFile(page, name) {
  const existing = lines(page).first();
  if (await existing.isVisible()) await existing.click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(name);
  await picker(page).getByText(name, { exact: true }).first().click({ timeout: 12000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  await editor(page).getByRole('tab', { selected: true, name: new RegExp(name.replace('.', '\\.')) })
    .first().waitFor({ timeout: 10000 });
}

async function showText(page, text) {
  await page.waitForFunction(expected => {
    const visible = [...document.querySelectorAll('.monaco-editor .view-lines .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ').replace(/^\s+$/, ''))
      .join('\n');
    return visible.includes(expected);
  }, text, { timeout: 10000 });
}

const position = (page, line, column) => status(page).getByText(`Ln ${line}, Col ${column}`, { exact: true })
  .first().waitFor({ timeout: 10000 });

async function exerciseSqlKeymap090(page, step) {
  await openFile(page, routinesFile);
  await placeCursor(page, 'SELECT ', 0);
  await page.keyboard.press('Alt+ArrowDown');
  await position(page, 3, 18);
  await page.keyboard.press('Alt+ArrowDown');
  await position(page, 7, 17);
  step('SQL routine declarations → Alt+Down', 'Visited the procedure and function identifiers, skipping the declaration-like SQL literal.');
  await page.keyboard.press('Alt+ArrowUp');
  await position(page, 3, 18);
  step('SQL routine declarations → Alt+Up', 'Returned from the function to the previous procedure name across the compound body.');

  await openFile(page, statementFile);
  await placeCursor(page, firstProjection, 0);
  await page.keyboard.press('Control+Shift+ArrowDown');
  await showText(page, `${secondStatement}\n\nSELECT ${firstProjection},\n  ${secondProjection};`);
  step('SQL editor → Ctrl+Shift+Down', 'Moved one entire two-line SQL statement past its neighbor, preserving its projection and separator.');
  await page.keyboard.press('Control+Shift+ArrowUp');
  await showText(page, statementText.trimEnd());
  step('SQL editor → Ctrl+Shift+Up', 'Moved the whole statement back from the retained caret.');

  await placeCursor(page, secondProjection, 0);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await showText(page, `SELECT ${secondProjection},\n  ${firstProjection};`);
  step('SQL editor → Ctrl+Alt+Shift+Left', 'Moved a complete selected projection before its sibling, retaining its alias.');
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await showText(page, statementText.trimEnd());
  step('SQL editor → Ctrl+Alt+Shift+Right', 'Moved the same projection back and kept the list syntactically delimited.');

  await openFile(page, completionFile);
  await placeCursor(page, completionText, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+Enter');
  await showText(page, `${completionText});`);
  await position(page, 2, 1);
  step('SQL editor → Ctrl+Shift+Enter', 'Closed the unfinished expression, inserted its terminator and moved the cursor to a new line.');
  await page.keyboard.press('Control+z');
  await position(page, 1, completionText.length + 1);
}

module.exports = { seedSqlKeymap090, exerciseSqlKeymap090 };
