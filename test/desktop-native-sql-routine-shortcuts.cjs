'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-routine-statement-shortcuts.sql';
const first = 'SELECT 11 AS marker; -- first marker';
const second = 'SELECT 22 AS marker; # second marker';
const last = 'SELECT ABS(17';
const viewLines = '[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line';

function seedSqlRoutineShortcutFixture(project) {
  fs.writeFileSync(path.join(project, file), [
    'DELIMITER $$', 'CREATE PROCEDURE rb_statement_keys(IN ready INT)', 'BEGIN', '  IF ready = 1 THEN',
    '    ' + first, '    ' + second, '  ELSE', '    SELECT 33 AS marker;', '  END IF;',
    '  ' + last + ' -- inline note', 'END$$', 'DELIMITER ;', ''
  ].join('\n'), { flag: 'wx' });
}

async function verifyOrder(page, preceding, following) {
  await page.waitForFunction(({ selector, preceding, following }) => {
    const rows = Array.from(document.querySelectorAll(selector), row => row.textContent.replaceAll('\u00a0', ' '));
    const first = rows.findIndex(row => row.includes(preceding));
    return first >= 0 && rows[first + 1]?.includes(following) && rows[first + 2]?.trim() === 'ELSE';
  }, { selector: viewLines, preceding, following }, { timeout: 10000 });
}

async function exerciseSqlRoutineShortcuts(page, step) {
  await openSqlFixture(page, file);
  await placeCursor(page, last, last.length - 1);
  await page.keyboard.press('Control+Shift+Enter');
  await page.locator(viewLines).filter({ hasText: 'SELECT ABS(17); -- inline note' }).first().waitFor({ timeout: 10000 });
  await page.locator('[id="workbench.parts.statusbar"]').getByText(/^Ln 11, Col 3$/).first().waitFor({ timeout: 10000 });
  step('SQL routine editor → Ctrl+Shift+Enter',
    'Closed the unfinished routine expression, inserted its inner semicolon and left the caret on a blank indented line before END.');

  await placeCursor(page, second, 7);
  await page.keyboard.press('Control+Shift+ArrowUp');
  await verifyOrder(page, second, first);
  step('SQL routine editor → Ctrl+Shift+Up',
    'Moved the second statement above its sibling inside the IF branch, retaining both comments and the ELSE boundary.');
  await page.keyboard.press('Control+Shift+ArrowDown');
  await verifyOrder(page, first, second);
  await page.keyboard.press('Control+Shift+ArrowDown');
  await verifyOrder(page, first, second);
  step('SQL routine editor → Ctrl+Shift+Down',
    'Moved the statement back from its retained caret and prevented another move across ELSE.');
}

module.exports = { seedSqlRoutineShortcutFixture, exerciseSqlRoutineShortcuts };
