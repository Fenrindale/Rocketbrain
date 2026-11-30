'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const fixtures = {
  'sql-surround-query-018.sql': 'SELECT\n  -17 AS wrapped_query; -- outside the query\nSELECT 88 AS untouched;\n',
  'sql-surround-cte-018.sql': 'WITH cte AS (SELECT 21 AS wrapped_cte)\nSELECT wrapped_cte FROM cte;\n',
  'sql-surround-function-018.sql': 'SELECT -17 AS wrapped_function;\n'
};
const proofLabels = [
  'Database multiline derived table → Ctrl+Alt+T',
  'Database common table expression → Ctrl+Alt+T',
  'Database selected SQL expression and function name → Ctrl+Alt+T'
];

function seedSqlSurround018(project) {
  for (const [name, source] of Object.entries(fixtures)) {
    fs.writeFileSync(path.join(project, name), source, { flag: 'wx' });
  }
}

async function expectEditorLines(page, lines) {
  await page.waitForFunction(expected => {
    const lines = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ').trim());
    return lines.some((_line, index) => expected.every((text, offset) => lines[index + offset] === text));
  }, lines, { timeout: 10000 });
}

async function choose(page, label) {
  await page.locator('[id="workbench.parts.editor"] .monaco-editor.focused:visible').first().waitFor({ timeout: 10000 });
  await page.mouse.move(1, 1);
  await page.keyboard.press('Control+Alt+t');
  await page.locator('.quick-input-widget:visible').getByText(label, { exact: true }).click({ timeout: 10000 });
}

async function exerciseSqlSurround018(page, step) {
  await openSqlFixture(page, 'sql-surround-query-018.sql');
  await placeCursor(page, 'wrapped_query', 1);
  await choose(page, 'SELECT from subquery');
  await expectEditorLines(page, [
    'SELECT * FROM (', 'SELECT', '-17 AS wrapped_query', ') AS subquery; -- outside the query', 'SELECT 88 AS untouched;'
  ]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expectEditorLines(page, ['SELECT', '-17 AS wrapped_query; -- outside the query', 'SELECT 88 AS untouched;']);
  step(proofLabels[0], 'Wrapped the entire multiline query from its caret and verified its trailing comment, neighboring statement and Undo.');

  await openSqlFixture(page, 'sql-surround-cte-018.sql');
  await placeCursor(page, 'SELECT wrapped_cte FROM cte;', 8);
  await choose(page, 'Common table expression (CTE)');
  await expectEditorLines(page, [
    'WITH cte_2 AS (', 'WITH cte AS (SELECT 21 AS wrapped_cte)', 'SELECT wrapped_cte FROM cte', ')', 'SELECT * FROM cte_2;'
  ]);
  await page.keyboard.type('renamed_cte');
  await expectEditorLines(page, [
    'WITH renamed_cte AS (', 'WITH cte AS (SELECT 21 AS wrapped_cte)', 'SELECT wrapped_cte FROM cte', ')', 'SELECT * FROM renamed_cte;'
  ]);
  await page.keyboard.press('Escape');
  step(proofLabels[1], 'Selected an unused CTE name and changed both occurrences together while retaining the original nested CTE.');

  await openSqlFixture(page, 'sql-surround-function-018.sql');
  await placeCursor(page, '-17', -1);
  for (let index = 0; index < 3; index++) await page.keyboard.press('Shift+ArrowRight');
  await choose(page, 'Function (expression)');
  await expectEditorLines(page, ['SELECT (-17) AS wrapped_function;']);
  await page.keyboard.type('ABS');
  await expectEditorLines(page, ['SELECT ABS(-17) AS wrapped_function;']);
  await page.keyboard.press('Escape');
  step(proofLabels[2], 'Typed ABS directly at the function-name stop and verified it precedes the unchanged expression and projection name.');
}

module.exports = { seedSqlSurround018, exerciseSqlSurround018, proofLabels };
