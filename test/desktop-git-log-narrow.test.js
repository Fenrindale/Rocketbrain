'use strict';

// The columns of the Log beside an open Show Diff Preview, where the commits have little room.
const assert = require('node:assert/strict'), test = require('node:test');
const runtime = require('./helpers/browser-runtime').browserRuntime(), { openGitWindow } = require('./helpers/git-window-page'), { repository } = require('./helpers/git-repository');

test('the columns of the Log get narrower with the table and never lie over each other', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await repository(t); await repo.commit('A commit with quite a long message for its row', { 'a.txt': 'a\n' }); await repo.commit('Another one', { 'a.txt': 'b\n' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(); await openGitWindow(page, { root: repo.root }); await page.waitForSelector('.rb-gitw-commit .rb-gitw-date');
  for (const width of [900, 420, 230]) {
    const rows = await page.evaluate(width => { const table = document.querySelector('.rb-gitw-table'); table.style.flex = 'none'; table.style.width = `${width}px`; const right = table.getBoundingClientRect().right;
      return [...document.querySelectorAll('.rb-gitw-commit')].map(row => ({ right, cells: ['subject', 'author', 'date'].map(name => { const box = row.querySelector(`.rb-gitw-${name}`).getBoundingClientRect(); return [box.left, box.right]; }), title: row.querySelector('.rb-gitw-title').getBoundingClientRect().width })); }, width);
    assert.equal(rows.length, 2);
    for (const { cells, right, title } of rows) { assert.ok(title > 20, `the message can be read at ${width}`); assert.ok(cells[0][1] <= cells[1][0] + 1 && cells[1][1] <= cells[2][0] + 1 && cells[2][1] <= right + 1, JSON.stringify([width, cells, right])); }
    if (width === 900) assert.ok(Math.abs(rows[0].cells[2][1] - rows[0].cells[2][0] - 138) < 1, 'with room the date keeps its width');
  }
});
