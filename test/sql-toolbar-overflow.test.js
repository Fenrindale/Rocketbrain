'use strict';

// A SQL toolbar too narrow for its actions hides the last ones behind ">" at the right end of its left part, and ">" shows the whole
// left part in a row of its own, as DataGrip 2026.3 did above intent.sql (docs/desktop-04300-toolbar-overflow.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const runtime = browserRuntime(), browserOnly = { skip: runtime.skip || false };

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', 'editor-background': '#1e1f22', 'widget-border': '#43454a' };

async function toolbarPage(t, width) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './rocketbrainSqlConsoleToolbar';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await tab.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px">
      <div class="part editor" style="position:absolute;left:100px;top:40px;width:${width}px;height:400px"><div class="content">
        <div class="editor-group-container active"><div class="breadcrumbs-below-tabs" style="display:flex;height:28px"><div class="breadcrumbs-control">crumbs</div></div>
        <div class="editor-container"></div></div></div></div>
      <button id="global-execute">Run SQL</button>
    </div>`);
  await tab.addScriptTag({ content: script });
  await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.state = { mode: 'database', context: { isWorkspaceTrusted: true, 'rocketbrain.sqlToolbarRunnable': true, 'rocketbrain.sqlToolbarAutocommit': true }, resource: undefined, runs: [] };
    window.file = (path, scheme = 'file') => ({ scheme, path, toString: () => `${scheme}://${path}` });
    window.bar = made.createSqlConsoleToolbar({
      root, window, styles: '', openParametersWindow: async () => { throw Error('not here'); },
      editorPart: document.querySelector('.part.editor'), mode: () => state.mode, context: key => state.context[key],
      activeResource: () => state.resource, globalExecute: () => document.getElementById('global-execute'),
      onEditorChange: () => ({ dispose() {} }), execute: async (command, ...args) => { state.runs.push(command); return undefined; }, error: () => {},
    });
    const name = part => part.classList.contains('rb-sql-console-separator') ? '|' : part.classList.contains('rb-sql-console-spacer') ? '<->' : part.getAttribute('aria-label');
    const shown = part => part.getClientRects().length > 0;
    window.read = selector => {
      const toolbar = document.querySelector(selector), more = toolbar.querySelector('.rb-sql-console-more'), row = document.querySelector('.rb-sql-console-overflow');
      return { parts: [...toolbar.children].filter(shown).map(name), fits: toolbar.scrollWidth <= toolbar.clientWidth + 1,
        more: more && shown(more) ? (box => [Math.round(box.left), Math.round(box.right)])(more.getBoundingClientRect()) : undefined,
        row: row ? { parts: [...row.children].filter(shown).map(name), box: (box => [Math.round(box.left), Math.round(box.top), Math.round(box.width)])(row.getBoundingClientRect()) } : undefined,
        bar: (box => [Math.round(box.left), Math.round(box.bottom), Math.round(box.top)])(toolbar.getBoundingClientRect()) };
    };
  });
  return tab;
}

const consoleParts = ['Execute Ctrl+Enter', 'Explain', '|', 'Browse Query History Ctrl+Alt+E', 'View Parameters', 'Query Execution Settings', '|', 'In-Editor Results', '|',
  'Tx: Auto', '|', 'Cancel Running Statements Ctrl+F2', '|', 'Playground', 'Write, Explain, or Improve SQL with AI (Double Ctrl)'];

test('a wide console toolbar shows every action and no ">"', browserOnly, async t => {
  const tab = await toolbarPage(t, 900);
  const wide = await tab.evaluate(() => { state.context['rocketbrain.dbFiles.managedConsoleActive'] = true; state.resource = file('/c/console.sql', 'rocketbrain-console'); bar.refresh(); return read('.rb-sql-console-toolbar'); });
  assert.deepEqual(wide.parts, [...consoleParts, '<->', '<schema>']);
  assert.equal(wide.more, undefined);
  assert.equal(wide.fits, true);
});

test('a narrow console toolbar hides its last actions behind ">" and keeps the schema at the right', browserOnly, async t => {
  const tab = await toolbarPage(t, 330);
  const narrow = await tab.evaluate(() => { state.context['rocketbrain.dbFiles.managedConsoleActive'] = true; state.resource = file('/c/console.sql', 'rocketbrain-console'); bar.refresh(); return read('.rb-sql-console-toolbar'); });
  const at = narrow.parts.indexOf('More');
  assert.ok(at > 0 && at < consoleParts.length, JSON.stringify(narrow.parts));
  assert.deepEqual(narrow.parts.slice(0, at), consoleParts.slice(0, at), 'the first actions stay in their order');
  assert.deepEqual(narrow.parts.slice(at + 1), ['<->', '<schema>']);
  assert.equal(narrow.fits, true);
  // ">" opens every action of the left part in a row over the bar; Escape puts them back.
  const open = await tab.evaluate(() => { document.querySelector('.rb-sql-console-more').click(); return read('.rb-sql-console-toolbar:not(.rb-sql-console-overflow)'); });
  assert.deepEqual(open.row.parts, consoleParts);
  assert.equal(open.row.box[1], open.bar[2], 'the row lies over the bar');
  assert.equal(open.row.box[0], open.bar[0], 'at its left edge');
  const closed = await tab.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return read('.rb-sql-console-toolbar'); });
  assert.equal(closed.row, undefined);
  assert.deepEqual(closed.parts, narrow.parts);
  // An action of the row runs and leaves it open; the list of one opens under it.
  const ran = await tab.evaluate(() => {
    document.querySelector('.rb-sql-console-more').click();
    document.querySelector('.rb-sql-console-overflow [aria-label="Browse Query History Ctrl+Alt+E"]').click();
    return { runs: state.runs, row: !!document.querySelector('.rb-sql-console-overflow'), parts: read('.rb-sql-console-toolbar').parts };
  });
  assert.deepEqual(ran.runs, ['rocketbrain.sql.queryHistory']);
  assert.equal(ran.row, true);
  const kept = await tab.evaluate(() => {
    document.querySelector('.rb-sql-console-overflow [aria-label="Playground"]').click();
    return { row: !!document.querySelector('.rb-sql-console-overflow'), menu: !!document.querySelector('.rb-sql-console-resolve-menu') };
  });
  assert.deepEqual(kept, { row: true, menu: true });
  // Outside the row, it closes.
  const outside = await tab.evaluate(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return !!document.querySelector('.rb-sql-console-overflow'); });
  assert.equal(outside, false);
  assert.deepEqual(await tab.evaluate(() => read('.rb-sql-console-toolbar').parts), narrow.parts);
});

test('">" opens its row when the mouse comes over it, holds back the press that was meant for it and closes when the mouse leaves', browserOnly, async t => {
  const tab = await toolbarPage(t, 330), isOpen = () => tab.evaluate(() => !!document.querySelector('.rb-sql-console-overflow')), runs = () => tab.evaluate(() => state.runs);
  await tab.evaluate(() => { state.context['rocketbrain.dbFiles.managedConsoleActive'] = true; state.resource = file('/c/console.sql', 'rocketbrain-console'); bar.refresh(); });
  const more = await tab.locator('.rb-sql-console-more').boundingBox(), middle = [more.x + more.width / 2, more.y + more.height / 2];
  await tab.mouse.move(600, 500); await tab.mouse.move(...middle); assert.equal(await isOpen(), true, 'without a press');
  await tab.mouse.down(); await tab.mouse.up(); assert.equal(await isOpen(), true); assert.deepEqual(await runs(), [], 'the press was for ">"');
  await tab.waitForTimeout(400); await tab.locator('.rb-sql-console-overflow [aria-label="Browse Query History Ctrl+Alt+E"]').click();
  assert.deepEqual(await runs(), ['rocketbrain.sql.queryHistory']); assert.equal(await isOpen(), true, 'an action leaves it open');
  await tab.mouse.move(600, 500); await tab.waitForTimeout(450); assert.equal(await isOpen(), false);
  // While a list of it is open the mouse may go there.
  await tab.mouse.move(...middle); await tab.waitForTimeout(400); await tab.locator('.rb-sql-console-overflow [aria-label="Playground"]').click(); await tab.mouse.move(600, 500); await tab.waitForTimeout(450); assert.equal(await isOpen(), true);
  // With the keyboard the first action gets the focus.
  await tab.keyboard.press('Escape'); await tab.keyboard.press('Escape'); await tab.waitForTimeout(50); assert.equal(await isOpen(), false);
  await tab.locator('.rb-sql-console-more').focus(); await tab.keyboard.press('Enter'); assert.equal(await tab.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Execute Ctrl+Enter');
});

test('the toolbar of a file without a data source folds the same way, and widening it brings the actions back', browserOnly, async t => {
  const tab = await toolbarPage(t, 300);
  const narrow = await tab.evaluate(async () => {
    state.context['rocketbrain.db.sqlFileToolbar'] = { '/d:/w/cte.sql': 'Generic SQL' }; state.resource = file('/D:/w/cte.sql'); bar.refresh();
    return read('.rb-sql-file-toolbar');
  });
  assert.ok(narrow.parts.includes('More'), JSON.stringify(narrow.parts));
  assert.deepEqual(narrow.parts.slice(-3), ['<->', 'Generic SQL', '<data source>']);
  const wide = await tab.evaluate(async () => {
    document.querySelector('.part.editor').style.width = '900px';
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    return read('.rb-sql-file-toolbar');
  });
  assert.deepEqual(wide.parts, ['Execute Ctrl+Enter', '|', 'Query Execution Settings', '|', 'Script', 'Write, Explain, or Improve SQL with AI (Double Ctrl)', '<->', 'Generic SQL', '<data source>']);
});
