'use strict';

// The window of Full-text Search (desktop/workbench/rocketbrainFullTextSearch.ts) on a test page. The extension is stood in for by the
// answers below; its side is tested in test/full-text-search-vscode.test.js.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { findBundle, openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
const load = async () => { const made = { exports: {} }; Function('module', 'exports', await findBundle({ format: 'cjs', platform: 'node' }))(made, made.exports); return made.exports; };
const facts = { token: '4', text: 'ab', mode: 'contains', columns: 'all', limit: 10, chosen: [{ source: 'file-1' }],
  sources: [{ id: 'file-1', name: 'kept.sqlite', dialect: 'sqlite', engine: 'sqlite', family: 'live', schemas: [{ name: 'main', tables: [{ name: 'shelf', kind: 'table' }, { name: 'notes', kind: 'table' }] }] }] };

test('the statements of the preview are drawn in the colors of SQL', async () => {
  const { fullTextPieces } = await load();
  assert.deepEqual(fullTextPieces("SELECT t.*\nWHERE id = 12 OR a LIKE 'it''s'"), [{ text: 'SELECT', className: 'rb-fts-keyword' }, { text: ' t.*\n' }, { text: 'WHERE', className: 'rb-fts-keyword' }, { text: ' id = ' },
    { text: '12', className: 'rb-fts-number' }, { text: ' ' }, { text: 'OR', className: 'rb-fts-keyword' }, { text: ' a ' }, { text: 'LIKE', className: 'rb-fts-keyword' }, { text: ' ' }, { text: "'it''s'", className: 'rb-fts-string' }]);
});

async function withWindow(work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    await openFind(page, { files: { 'notes.txt': '' }, mode: 'database', width: 1400, height: 850 });
    await page.evaluate(facts => {
      const root = document.querySelector('.monaco-workbench'); window.asked = [];
      const host = { root, closeDialog: undefined, menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined, focusBack: previous => previous?.focus(),
        run: async (command, request) => { window.asked.push([command, request]); return { title: 'Preview (kept.sqlite)', text: `SELECT t.*\nFROM shelf t\nWHERE code LIKE '%${request.text}%'\nLIMIT ${request.limit};` }; } };
      window.result = undefined; finding.showFullTextSearch(host, facts).then(value => { window.result = value ?? null; });
    }, facts);
    const dialog = page.locator('.rb-fts-window');
    await dialog.waitFor();
    await work({ page, dialog, asked: () => page.evaluate(() => JSON.parse(JSON.stringify(window.asked.splice(0)))), result: () => page.waitForFunction(() => window.result !== undefined).then(() => page.evaluate(() => window.result)),
      shot: name => process.env.RB_PD_SHOTS ? dialog.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }) : undefined,
      box: async locator => { const [outer, inner] = [await dialog.boundingBox(), await locator.boundingBox()]; return [Math.round(inner.x - outer.x), Math.round(inner.y - outer.y), Math.round(inner.width), Math.round(inner.height)]; } });
    assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}

test('Full-text Search asks what to look for in the tables of the chosen source and shows the statements', browser, async () => {
  await withWindow(async ({ page, dialog, asked, result, shot, box }) => {
    const size = await dialog.boundingBox(); assert.deepEqual([Math.round(size.width), Math.round(size.height)], [825, 608]);
    assert.equal(await dialog.getAttribute('aria-label'), 'Full-text Search');
    const text = page.getByRole('textbox', { name: 'Text to find' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Text to find');
    assert.deepEqual(await text.evaluate(input => [input.value, input.selectionStart, input.selectionEnd]), ['ab', 0, 2]);
    assert.deepEqual(await page.locator('.rb-fts-left [role=treeitem]').evaluateAll(list => list.map(row => `${row.textContent.trim()}${row.getAttribute('aria-selected') === 'true' ? ' *' : ''}`)), ['kept.sqlite *', 'main', 'shelf', 'notes']);
    assert.deepEqual(await page.locator('.rb-fts-mode option').allTextContents(), ['Contains', 'Starts with', 'Ends with', 'Matches', 'LIKE pattern']);
    assert.deepEqual(await page.locator('.rb-fts-columns option').allTextContents(), ['Text columns', 'Only columns with full-text search indexes', 'Numeric columns', 'All columns']);
    assert.equal(await page.locator('.rb-fts-columns').inputValue(), 'all');
    assert.deepEqual(await page.locator('.rb-fts-case input').evaluate(input => [input.checked, input.disabled]), [true, true]);
    // The right side starts where the original's does, 280 from the left edge.
    const mode = await box(page.locator('.rb-fts-mode'));
    assert.ok(Math.abs(mode[0] - 280) <= 12, `combo at ${mode}`);
    await page.waitForFunction(() => /LIMIT 10;/.test(document.querySelector('.rb-fts-preview')?.textContent ?? ''));
    assert.equal(await page.locator('.rb-fts-fold-title').textContent(), 'Preview (kept.sqlite)');
    assert.equal(await page.locator('.rb-fts-preview .rb-fts-string').first().textContent(), "'%ab%'");
    await shot('fts-window');

    await text.fill('12'); await page.locator('.rb-fts-limit').fill('5');
    await page.waitForFunction(() => /'%12%'\nLIMIT 5;/.test(document.querySelector('.rb-fts-preview')?.textContent ?? ''));
    assert.deepEqual((await asked()).at(-1), ['rocketbrain.db.fullText.preview', { token: '4', picked: [{ source: 'file-1' }], text: '12', mode: 'contains', columns: 'all', limit: 5 }]);
    await page.locator('.rb-fts-fold').click(); assert.equal(await page.locator('.rb-fts-preview').isHidden(), true);
    await page.locator('.rb-fts-fold').click(); assert.equal(await page.locator('.rb-fts-preview').isVisible(), true);
    await page.locator('.rb-fts-mode').selectOption('startsWith'); await page.locator('.rb-fts-columns').selectOption('text');
    await page.locator('.rb-fts-left [role=treeitem]', { hasText: 'notes' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    assert.deepEqual(await result(), { token: '4', picked: [{ source: 'file-1', schema: 'main', table: 'notes' }], text: '12', mode: 'startsWith', columns: 'text', limit: 5 });
  });
});

test('an empty text and a wrong number keep the window open, and Escape closes it without a search', browser, async () => {
  await withWindow(async ({ page, result }) => {
    const text = page.getByRole('textbox', { name: 'Text to find' });
    await text.fill(''); await page.getByRole('button', { name: 'Search', exact: true }).click();
    assert.match(await page.locator('.rb-fts-window').textContent(), /Enter the text to search for\./u);
    await text.fill('x'); await page.locator('.rb-fts-limit').fill('0'); await page.getByRole('button', { name: 'Search', exact: true }).click();
    assert.match(await page.locator('.rb-fts-window').textContent(), /between 1 and 100000/u);
    await page.keyboard.press('Escape');
    assert.equal(await result(), null);
  });
});
