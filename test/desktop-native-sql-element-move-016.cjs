'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const filename = 'sql-element-move-016.sql';
const insert = "INSERT INTO rb_move_keys (label, id) VALUES ('first', 1), (CONCAT('second', '!'), 2);";
const swapped = "INSERT INTO rb_move_keys (id, label) VALUES (1, 'first'), (2, CONCAT('second', '!'));";
const update = "UPDATE rb_move_keys SET label = CONCAT('ready', '!'), id = 3 WHERE id = 2;";
const updated = "UPDATE rb_move_keys SET id = 3, label = CONCAT('ready', '!') WHERE id = 2;";
const proofLabels = {
  D100: 'Database SQL column and value pairs → Ctrl+Alt+Shift+Left',
  D101: 'Database SQL column and value pairs → Ctrl+Alt+Shift+Right'
};

function seedSqlElementMove(project) {
  fs.writeFileSync(path.join(project, filename), [insert, update, ''].join('\n'), { flag: 'wx' });
}

async function expectLine(page, expected) {
  await page.waitForFunction(text => Array.from(document.querySelectorAll(
    '[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line'
  )).some(line => line.textContent.replaceAll('\u00a0', ' ') === text), expected, { timeout: 10000 });
}

async function exerciseSqlElementMove(page, step) {
  await openSqlFixture(page, filename);
  await placeCursor(page, insert, insert.indexOf('label') + 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await expectLine(page, swapped);
  await placeCursor(page, update, update.indexOf('label') + 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await expectLine(page, updated);
  step(proofLabels.D101, 'Moved the explicit column with its value in both INSERT rows, then moved an UPDATE assignment while preserving WHERE.');

  await placeCursor(page, swapped, swapped.indexOf('CONCAT') + 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await expectLine(page, insert);
  await placeCursor(page, updated, updated.indexOf('label') + 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await expectLine(page, update);
  step(proofLabels.D100, 'Moved a selected nested value left with the corresponding column and every row, then restored the original assignment order.');
}

module.exports = { seedSqlElementMove, exerciseSqlElementMove, proofLabels };
