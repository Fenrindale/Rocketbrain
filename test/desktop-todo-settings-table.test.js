'use strict';

// Editor > TODO's Patterns table in a real page (desktop/workbench/rocketbrainDatabaseMiscPages.ts with todoRows), for what the installed
// 0.282.0 got wrong: a Case Sensitive box on another row changes on the first click and selects that row, as the originals do, and the
// table keeps the focus after Remove and when a pattern dialog closes, so the next key still reaches it. The installed 0.283.0 still lost
// it there: the Settings dialog empties the page before the page draws, which this test now does too.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('TODO Patterns: a box on another row changes in one click and the table keeps the focus after Remove and a dialog', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
  const workbench = path.resolve(__dirname, '../desktop/workbench');
  const entry = `import { createDatabaseMiscPage, keepTableFocus } from './rocketbrainDatabaseMiscPages';
    import { todoRows } from './rocketbrainSystemSettingsPages';
    export { createDatabaseMiscPage, keepTableFocus, todoRows };`;
  const bundle = esbuild.buildSync({ stdin: { contents: entry, resolveDir: workbench, loader: 'ts' }, bundle: true, format: 'iife',
    globalName: 'rb', write: false }).outputFiles[0].text;
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif">
    <div class="rb-settings-content" style="position: relative; width: 640px"></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') });
  // A right margin on checkboxes (Code OSS's, or the table cells' own) must not move the box in its column.
  await page.addStyleTag({ content: '.monaco-workbench input[type="checkbox"] { margin: 0 8px 0 4px; }' });
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const host = { element(tag, className) { const item = document.createElement(tag); if (className) item.className = className; return item; } };
    window.state = { patterns: [{ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
      { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false },
      { id: 'note', pattern: '\\bNOTE\\b.*', icon: 'info', caseSensitive: false }], filters: [] };
    window.selected = { pattern: -1, filter: -1 };
    const content = document.querySelector('.rb-settings-content');
    // A pattern dialog stand-in: it takes the focus, and closing it hands the focus back as the settings dialog's does.
    window.openDialog = () => { const dialog = document.createElement('input'); dialog.id = 'dialog'; document.body.append(dialog); dialog.focus(); };
    // The Settings dialog's redraw (rocketbrainTitlebar.ts renderPage): it empties the page before the page draws, inside keepTableFocus.
    window.redraw = () => window.rb.keepTableFocus(content, () => { content.replaceChildren(); window.page.render(); });
    window.closeDialog = () => { document.getElementById('dialog').remove();
      content.querySelector('.rb-dbmisc-table[aria-label="Patterns"]').focus(); window.redraw(); };
    window.page = window.rb.createDatabaseMiscPage(host, { content, title: 'Editor › TODO', className: 'rb-dbmisc-todo', height: 545,
      value: () => true, stage() {},
      rows: () => window.rb.todoRows(window.state, window.selected, {
        select: (kind, index) => { if (kind === 'pattern') window.selected.pattern = index; else window.selected.filter = index; },
        open: () => window.openDialog(), add: () => window.openDialog(),
        remove: () => { window.state.patterns.splice(window.selected.pattern, 1);
          window.selected.pattern = Math.min(window.selected.pattern, window.state.patterns.length - 1); window.redraw(); },
        caseSensitive: (index, checked) => { window.state.patterns[index].caseSensitive = checked; } }, 611) });
    window.page.render();
  });
  const rows = () => page.evaluate(() => [...document.querySelector('.rb-dbmisc-table[aria-label="Patterns"]').querySelectorAll('.rb-dbmisc-row')]
    .map(row => `${row.getAttribute('aria-selected') === 'true' ? '*' : ''}${row.querySelector('input').checked ? '[x]' : '[ ]'} ${row.lastElementChild.textContent}`));
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? document.activeElement?.tagName);
  const box = index => page.locator('.rb-dbmisc-table[aria-label="Patterns"] .rb-dbmisc-row').nth(index).locator('input');
  // The box sits in the middle of its 96 px column whatever margin Code OSS gives checkboxes.
  assert.deepEqual(await page.evaluate(() => { const box = document.querySelector('.rb-dbmisc-box-column > input').getBoundingClientRect();
    const cell = box && document.querySelector('.rb-dbmisc-box-column').getBoundingClientRect();
    return Math.round((box.left + box.width / 2) - (cell.left + cell.width / 2)); }), 0);
  await box(1).click();
  assert.deepEqual(await rows(), ['[ ] \\bTODO\\b.*', '*[x] \\bFIXME\\b.*', '[ ] \\bNOTE\\b.*'], 'one click selects the row and changes its box');
  assert.equal(await focused(), 'Patterns');
  await box(1).click();
  assert.deepEqual(await rows(), ['[ ] \\bTODO\\b.*', '*[ ] \\bFIXME\\b.*', '[ ] \\bNOTE\\b.*']);
  // Alt+Delete removes the selected row; the table keeps the focus, so the next key moves the selection.
  await page.keyboard.press('Alt+Delete');
  assert.deepEqual(await rows(), ['[ ] \\bTODO\\b.*', '*[ ] \\bNOTE\\b.*']);
  assert.equal(await focused(), 'Patterns');
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await rows(), ['*[ ] \\bTODO\\b.*', '[ ] \\bNOTE\\b.*']);
  // The Remove button does not take the focus from the table either.
  await page.getByRole('button', { name: 'Remove' }).first().click();
  assert.deepEqual(await rows(), ['*[ ] \\bNOTE\\b.*']);
  assert.equal(await focused(), 'Patterns');
  // Enter opens the dialog; closing it brings the focus back to the table through the redraw.
  await page.keyboard.press('Enter');
  assert.equal(await focused(), 'dialog');
  await page.evaluate(() => window.closeDialog());
  assert.equal(await focused(), 'Patterns');
  await page.keyboard.press('Alt+Delete');
  assert.deepEqual(await rows(), []);
});
