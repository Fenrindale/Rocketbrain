'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const file = 'sql-paired-projection-move-020.sql';
const before = [
  'INSERT INTO transaction_probe (value_text, id, version)',
  'WITH incoming AS (SELECT id,value_text,version FROM transaction_probe)',
  "SELECT CONCAT(a.value_text, '!') AS projected_label, a.id AS projected_id, a.version",
  'FROM incoming a WHERE a.id = 1',
  "UNION ALL SELECT CONCAT('copy,', b.value_text), b.id, b.version",
  'FROM incoming b WHERE b.id = 2',
  'ORDER BY projected_id;'
];
const after = [
  'INSERT INTO transaction_probe (id, value_text, version)',
  before[1],
  "SELECT a.id AS projected_id, CONCAT(a.value_text, '!') AS projected_label, a.version",
  before[3],
  "UNION ALL SELECT b.id, CONCAT('copy,', b.value_text), b.version",
  before[5],
  before[6]
];
const proofLabels = {
  D100: 'Database SQL paired SELECT projections → Ctrl+Alt+Shift+Left',
  D101: 'Database SQL paired SELECT projections → Ctrl+Alt+Shift+Right'
};

function seedPairedSqlProjectionMove(project) {
  fs.writeFileSync(path.join(project, file), before.join('\n') + '\n', { flag: 'wx' });
}

async function exercisePairedSqlProjectionMove(page, step) {
  async function expectSource(expected) {
    await page.waitForFunction(expected => {
      const visible = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-line')]
        .filter(line => line.getBoundingClientRect().height > 0)
        .map(line => line.textContent.replaceAll('\u00a0', ' '));
      return visible.some((_line, at) => expected.every((line, offset) => visible[at + offset] === line));
    }, expected, { timeout: 10000 });
  }

  await openSqlFixture(page, file);
  await placeCursor(page, before[0], before[0].indexOf('value_text') + 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowRight');
  await expectSource(after);
  step(proofLabels.D101, 'Moved the destination column and its matching SELECT element in both UNION arms.');

  await placeCursor(page, after[4], after[4].indexOf('CONCAT') + 1);
  await page.keyboard.press('Control+Alt+Shift+ArrowLeft');
  await expectSource(before);
  step(proofLabels.D100, 'Moved the selected projection back in both arms with its destination column and preserved the CTE and ORDER BY.');
}

module.exports = { seedPairedSqlProjectionMove, exercisePairedSqlProjectionMove, proofLabels };
