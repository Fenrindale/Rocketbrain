'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const fixtures = {
  Java: {
    name: 'BlockNavFixture011.java', inside: 'rbJavaInsideBlock011', body: 3, opening: [2, 14], closing: [4, 4],
    lines: [
      'class BlockNavFixture011 {',
      '  void check() {',
      '    if (true) {',
      '      int rbJavaInsideBlock011 = 47;',
      '    }',
      '  }',
      '}'
    ]
  },
  Database: {
    name: 'block-nav-fixture-011.sql', inside: 'rb_inside_block_011', body: 4, opening: [3, 2], closing: [5, 2],
    lines: [
      'DELIMITER $$',
      'CREATE PROCEDURE rb_block_nav_fixture_011()',
      'BEGIN',
      '  IF 1 = 1 THEN',
      '    SELECT 47 AS rb_inside_block_011;',
      '  END IF;',
      'END$$',
      'DELIMITER ;'
    ]
  }
};
const editor = page => page.locator('[id="workbench.parts.editor"]');
const status = page => page.locator('[id="workbench.parts.statusbar"]');

function seedBlockNavigation(project) {
  for (const fixture of Object.values(fixtures)) {
    fs.writeFileSync(path.join(project, fixture.name), fixture.lines.join('\n') + '\n', { flag: 'wx' });
  }
}

async function openFile(page, name) {
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').first().waitFor({ timeout: 10000 });
  await page.keyboard.insertText(name);
  await picker.getByText(name, { exact: true }).first().click({ timeout: 10000 });
  await editor(page).getByRole('tab', { selected: true, name: new RegExp(name.replace('.', '\\.')) })
    .first().waitFor({ timeout: 10000 });
}

async function expectVisibleSource(page, text) {
  await page.waitForFunction(expected => {
    const lines = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replaceAll('\u00a0', ' '));
    return lines.join('\n').includes(expected);
  }, text, { timeout: 10000 });
}

async function exerciseBlockNavigation(page, mode, step) {
  const { name, inside, body, lines, opening, closing } = fixtures[mode];
  await openFile(page, name);
  const placeInside = async () => {
    await placeCursor(page, inside, 0);
    await page.keyboard.press('End');
  };
  const position = ([line, character]) => status(page).getByText(`Ln ${line + 1}, Col ${character + 1}`, { exact: true })
    .first().waitFor({ timeout: 10000 });

  for (const [key, label, target] of [['[', 'start', opening], [']', 'end', closing]]) {
    await placeInside();
    await page.keyboard.press('Control+' + key);
    await position(target);
    step(`${mode} editor → Ctrl+${key}`, `Moved the caret directly to the inner code block ${label}.`);
  }

  const marker = 'rb_selection_check_011';
  for (const [key, label, expected] of [
    ['[', 'start', lines[opening[0]].slice(0, opening[1]) + marker + '\n' + lines[body + 1]],
    [']', 'end', lines[body] + marker + lines[closing[0]].slice(closing[1])]
  ]) {
    await placeInside();
    await page.keyboard.press('Control+Shift+' + key);
    await page.keyboard.insertText(marker);
    await expectVisibleSource(page, expected);
    await page.keyboard.press('Control+z');
    await expectVisibleSource(page, lines.join('\n'));
    step(`${mode} editor → Ctrl+Shift+${key}`, `Verified the selection reaches the code block ${label} from the same caret and restored the fixture.`);
  }
}

module.exports = { seedBlockNavigation, exerciseBlockNavigation };
