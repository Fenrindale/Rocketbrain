'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor, openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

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
const status = page => page.locator('[id="workbench.parts.statusbar"]');

function seedBlockNavigation(project) {
  for (const fixture of Object.values(fixtures)) {
    fs.writeFileSync(path.join(project, fixture.name), fixture.lines.join('\n') + '\n', { flag: 'wx' });
  }
}

async function exerciseBlockNavigation(page, mode, step) {
  const { name, inside, body, lines, opening, closing } = fixtures[mode];
  await openSqlFixture(page, name);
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

  const absolute = ([line, character]) => lines.slice(0, line).reduce((length, row) => length + row.length + 1, character);
  const anchor = absolute([body, lines[body].length]);
  for (const [key, label, target] of [['[', 'start', opening], [']', 'end', closing]]) {
    await placeInside();
    await page.keyboard.press('Control+Shift+' + key);
    const [line, character] = target;
    const length = Math.abs(absolute(target) - anchor);
    await status(page).getByText(`Ln ${line + 1}, Col ${character + 1} (${length} selected)`, { exact: true })
      .first().waitFor({ timeout: 10000 });
    step(`${mode} editor → Ctrl+Shift+${key}`, `Selected exactly ${length} characters from the original caret to the block ${label}.`);
  }
}

module.exports = { seedBlockNavigation, exerciseBlockNavigation };
