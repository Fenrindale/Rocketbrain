'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const fixtures = {
  Java: {
    name: 'SurroundFixture011.java', marker: 'rb_java_surround_011',
    lines: ['class SurroundFixture011 {', '  void run() {', '    System.out.println("rb_java_surround_011");', '  }', '}'],
    surround: ['try / catch', 'try {\n      System.out.println("rb_java_surround_011");\n    } catch (Exception exception) {'],
    intention: ['Surround with do / while', 'do {\n      System.out.println("rb_java_surround_011");\n    } while (false);']
  },
  Database: {
    name: 'surround-fixture-011.sql', marker: 'rb_sql_surround_011',
    lines: ['SELECT 47 AS rb_sql_surround_011;'],
    surround: ['SELECT from subquery', 'SELECT * FROM (\n  SELECT 47 AS rb_sql_surround_011\n) AS subquery;'],
    intention: ['Surround with Common table expression (CTE)', 'WITH cte AS (\n  SELECT 47 AS rb_sql_surround_011\n)\nSELECT * FROM cte;']
  }
};
const editor = page => page.locator('[id="workbench.parts.editor"]');
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSurroundFixture(project) {
  for (const fixture of Object.values(fixtures)) {
    fs.writeFileSync(path.join(project, fixture.name), fixture.lines.join('\n') + '\n', { flag: 'wx' });
  }
}

async function visibleSource(page, source) {
  await page.waitForFunction(expected => {
    const lines = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' ').trimStart());
    return lines.join('\n').includes(expected);
  }, source.split('\n').map(line => line.trimStart()).join('\n'), { timeout: 10000 });
}

async function exerciseDesktopSurround(page, mode, step) {
  const { name, marker, lines, surround, intention } = fixtures[mode];
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(name);
  await picker(page).getByText(name, { exact: true }).first().click({ timeout: 10000 });
  await editor(page).getByRole('tab', { selected: true, name: new RegExp(name.replace('.', '\\.')) })
    .first().waitFor({ timeout: 10000 });

  await placeCursor(page, marker, 0);
  await page.keyboard.press('Control+Alt+t');
  await picker(page).getByText(surround[0], { exact: true }).click({ timeout: 10000 });
  await visibleSource(page, surround[1]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await visibleSource(page, lines.join('\n'));
  step(`${mode} editor → Ctrl+Alt+T`, `Selected ${surround[0]} from the popup and verified the applied surround and undo.`);

  await placeCursor(page, marker, 0);
  await page.keyboard.press('Alt+Enter');
  const action = page.locator('.action-widget:visible').getByText(intention[0], { exact: true });
  await action.click({ timeout: 12000 });
  await visibleSource(page, intention[1]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await visibleSource(page, lines.join('\n'));
  step(`${mode} editor → Alt+Enter`, `Applied the ${intention[0]} code action from the caret and verified undo.`);
}

module.exports = { seedSurroundFixture, exerciseDesktopSurround };
