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

async function focusElement(page, text, name, line) {
  const expected = page.locator('[id="workbench.parts.statusbar"]')
    .getByText(new RegExp('^Ln ' + line + ', Col ')).first();
  for (let attempt = 0; attempt < 3; attempt++) {
    await placeCursor(page, text, text.indexOf(name) + 1);
    try { await expected.waitFor({ timeout: 1500 }); return; }
    catch (error) { if (error.name !== 'TimeoutError' || attempt === 2) throw error; }
  }
}

async function exerciseSqlElementMove(page, step) {
  await openSqlFixture(page, filename);
  await focusElement(page, insert, 'label', 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await expectLine(page, swapped);
  await focusElement(page, update, 'label', 2);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await expectLine(page, updated);
  step(proofLabels.D101, 'Moved the explicit column with its value in both INSERT rows, then moved an UPDATE assignment while preserving WHERE.');

  await focusElement(page, swapped, 'CONCAT', 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await expectLine(page, insert);
  await focusElement(page, updated, 'label', 2);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await expectLine(page, update);
  step(proofLabels.D100, 'Moved a selected nested value left with the corresponding column and every row, then restored the original assignment order.');
}

module.exports = { seedSqlElementMove, exerciseSqlElementMove, proofLabels };
