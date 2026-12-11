'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

function browserRuntime() {
  const candidates = [
    process.env.ROCKETBRAIN_PLAYWRIGHT_PATH,
    'playwright',
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),
  ].filter(Boolean);
  let chromium;
  for (const candidate of candidates) {
    try { chromium = require(candidate).chromium; break; } catch { /* Try the next local runtime. */ }
  }
  if (!chromium) return { skip: 'Playwright is unavailable; set ROCKETBRAIN_PLAYWRIGHT_PATH to run the browser test.' };
  const programs = [
    process.env.ROCKETBRAIN_BROWSER_PATH,
    chromium.executablePath(),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean);
  const executablePath = programs.find(program => fs.existsSync(program));
  if (!executablePath) return { skip: 'A local Chromium browser is unavailable; set ROCKETBRAIN_BROWSER_PATH to run the browser test.' };
  return { chromium, executablePath };
}

const runtime = browserRuntime();

test('the Statements popup opens under the caret, marks the selected query and returns the chosen row', { skip: runtime.skip }, async () => {
  const esbuild = require('esbuild');
  const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainSqlConsoleToolbar.ts'), 'utf8');
  const script = esbuild.transformSync(source, { loader: 'ts', format: 'iife', globalName: 'toolbarModule' }).code;
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await page.setContent('<!doctype html><body><div id="root"></div></body>');
    const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8')
      .split('\n').filter(line => line.includes('.rb-sql-statement-')).join('\n');
    assert.ok(css.includes('.rb-sql-statement-chooser {'), 'the workbench styles the popup');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: script });
    await page.evaluate(() => {
      const calls = window.calls = [];
      window.controller = window.toolbarModule.createSqlConsoleToolbar({
        root: document.getElementById('root'), window, styles: '', editorPart: undefined,
        openParametersWindow: () => Promise.reject(new Error('unused')),
        mode: () => 'database', context: () => undefined, activeResource: () => undefined,
        globalExecute: () => undefined, onEditorChange: () => ({ dispose() {} }),
        execute: (command, ...args) => { calls.push(['execute', command, ...args]); return Promise.resolve(); },
        error: error => calls.push(['error', String(error)]),
        caretAnchor: () => ({ x: 300, y: 140, top: 122 }),
        highlight: (start, end) => { calls.push(['highlight', start, end]); return { dispose: () => calls.push(['clear', start, end]) }; },
        focusEditor: () => calls.push(['focusEditor']),
      });
    });
    const open = () => page.evaluate(() => {
      window.chosen = window.controller.chooseStatement({ statements: [
        { label: 'SELECT x+1 FROM c WHERE x<1000', start: 44, end: 73 },
        { label: 'SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000', start: 24, end: 73 },
        { label: 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000) SELECT x, x*2 AS y FROM c', start: 0, end: 101 },
      ] }).then(index => (window.result = index ?? 'none'));
      window.result = 'pending';
    });
    const state = () => page.evaluate(() => {
      const popup = document.querySelector('.rb-sql-statement-chooser');
      const box = popup?.getBoundingClientRect();
      return {
        open: !!popup, title: popup?.querySelector('.rb-sql-statement-title')?.textContent,
        rows: [...document.querySelectorAll('.rb-sql-statement-row')].map(row => row.textContent + (row.getAttribute('aria-selected') === 'true' ? ' *' : '')),
        customize: popup?.querySelector('.rb-sql-statement-customize')?.textContent,
        at: box && [Math.round(box.left), Math.round(box.top)],
        focus: document.activeElement?.className, result: window.result, calls: window.calls.splice(0),
      };
    });

    await open();
    let seen = await state();
    assert.equal(seen.title, 'Statements');
    assert.deepEqual(seen.rows, ['SELECT x+1 FROM c WHERE x<1000', 'SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000',
      'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000) SELECT x, x*2 AS y FROM c *']);
    assert.equal(seen.customize, 'Customize');
    assert.deepEqual(seen.at, [300, 140], 'the popup opens just under the caret');
    assert.equal(seen.focus, 'rb-sql-statement-list');
    assert.deepEqual(seen.calls, [['highlight', 0, 101]], 'the whole statement is marked first, as in DataGrip');

    await page.keyboard.press('ArrowDown');
    seen = await state();
    assert.equal(seen.rows[0], 'SELECT x+1 FROM c WHERE x<1000 *', 'Down wraps to the first row');
    assert.deepEqual(seen.calls, [['clear', 0, 101], ['highlight', 44, 73]]);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    seen = await state();
    assert.equal(seen.open, false);
    assert.equal(seen.result, 1, 'Enter runs the selected row');
    assert.deepEqual(seen.calls.slice(-2), [['clear', 24, 73], ['focusEditor']]);

    await open();
    await page.keyboard.press('Escape');
    seen = await state();
    assert.equal(seen.open, false);
    assert.equal(seen.result, 'none', 'Escape runs nothing');

    await open();
    await page.click('.rb-sql-statement-row >> nth=0');
    seen = await state();
    assert.equal(seen.result, 0, 'a click runs that row');

    await open();
    await page.mouse.click(900, 650);
    seen = await state();
    assert.equal(seen.open, false);
    assert.equal(seen.result, 'none', 'a click outside closes the popup');

    await open();
    await page.click('.rb-sql-statement-customize');
    seen = await state();
    assert.equal(seen.result, 'none');
    assert.deepEqual(seen.calls.find(call => call[0] === 'execute'),
      ['execute', 'rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' }], 'Customize opens the Execute settings page');

    assert.equal(await page.evaluate(() => window.controller.chooseStatement({ statements: [] })), undefined);
  } finally {
    await browser.close();
  }
});
