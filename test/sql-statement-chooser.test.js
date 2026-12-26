'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');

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
      .split('\n').filter(line => line.includes('.rb-sql-statement-') || /\.rb-(?:unwrap|recent)-/.test(line) || line.includes('.rb-workbench .rb-numbered')).join('\n');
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
        preview: (keep, gone) => { calls.push(['preview', keep, gone]); return { dispose: () => calls.push(['clear']) }; },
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

    // With more than one statement in the text, the statement at the caret is chosen and all of the text stands below it.
    await page.evaluate(() => { window.result = 'pending'; window.calls.length = 0; window.controller.chooseStatement({ selected: 1, statements: [{ label: 'select 2', start: 8, end: 16 }, { label: 'select (select 2) + 1', start: 0, end: 21 }, { label: 'select (select 2) + 1; select 3;', start: 0, end: 32 }] }).then(index => (window.result = index ?? 'none')); });
    seen = await state();
    assert.deepEqual([seen.rows, seen.calls], [['select 2', 'select (select 2) + 1 *', 'select (select 2) + 1; select 3;'], [['highlight', 0, 21]]]);
    await page.keyboard.press('End'); await page.keyboard.press('Enter'); seen = await state(); assert.equal(seen.result, 2); assert.deepEqual(seen.calls.slice(0, 2), [['clear', 0, 21], ['highlight', 0, 32]]);

    await open();
    await page.click('.rb-sql-statement-customize');
    seen = await state();
    assert.equal(seen.result, 'none');
    assert.deepEqual(seen.calls.find(call => call[0] === 'execute'),
      ['execute', 'rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' }], 'Customize opens the Execute settings page');

    assert.equal(await page.evaluate(() => window.controller.chooseStatement({ statements: [] })), undefined);

    // Unwrap/Remove: the closest part comes first, and the editor shows what stays and what goes.
    await page.evaluate(() => {
      window.result = 'pending';
      window.calls.length = 0;
      window.controller.chooseUnwrap({ choices: [
        { label: "Unwrap 'if...'", keep: [[10, 20]], gone: [[0, 10], [20, 25]] }, { label: "Unwrap 'for...'", keep: [[0, 25]], gone: [] },
      ] }).then(index => (window.result = index ?? 'none'));
    });
    seen = await state();
    assert.deepEqual([seen.title, seen.rows, seen.customize, seen.at, seen.focus],
      ['Unwrap or remove a part', ["Unwrap 'if...' *", "Unwrap 'for...'"], undefined, [300, 140], 'rb-sql-statement-list']);
    assert.deepEqual(seen.calls, [['preview', [[10, 20]], [[0, 10], [20, 25]]]]);
    assert.deepEqual(await page.evaluate(() => [document.querySelector('.rb-unwrap-chooser').offsetWidth, document.querySelector('.rb-unwrap-chooser .rb-sql-statement-row').offsetHeight]), [265, 24]);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    seen = await state();
    assert.equal(seen.result, 1);
    assert.deepEqual(seen.calls, [['clear'], ['preview', [[0, 25]], []], ['clear'], ['focusEditor']]);
    assert.equal(await page.evaluate(() => window.controller.chooseUnwrap({})), undefined);

    // Introduce Parameter in a method that overrides another one: the method, and a box below it.
    await page.evaluate(() => {
      window.result = 'pending'; window.calls.length = 0;
      window.controller.chooseUnwrap({ name: 'Choose Method to Add Parameter', foot: { label: 'Refactor super method', on: true, off: true }, choices: [{ label: 'Below.twice(int, String)', keep: [[4, 9]] }] }).then(index => (window.result = index ?? 'none'));
    });
    seen = await state();
    assert.deepEqual([seen.title, seen.rows, seen.focus], ['Choose Method to Add Parameter', ['Below.twice(int, String) *'], 'rb-sql-statement-list']);
    assert.deepEqual(await page.evaluate(() => { const box = document.querySelector('.rb-sql-statement-foot input'), row = document.querySelector('.rb-sql-statement-foot'), popup = document.querySelector('.rb-unwrap-chooser'); return [row.textContent, box.checked, box.disabled, row.offsetHeight, popup.offsetWidth < 265, row.getBoundingClientRect().bottom <= popup.getBoundingClientRect().bottom]; }),
      ['Refactor super method', true, true, 25, true, true]);
    await page.keyboard.press('Enter');
    assert.equal((await state()).result, 0);

    await page.evaluate(() => {
      window.result = 'pending'; window.calls.length = 0;
      window.controller.chooseRecentUsages({ choices: [{ label: "Field 'side of class demo.Square' in Project Files" }, { label: "Abstract method 'area(double, boolean) of interface demo.Shape' in Project Files" }] }).then(index => (window.result = index ?? 'none'));
    });
    seen = await state();
    assert.deepEqual([seen.title, seen.rows.map(row => row.endsWith(' *')), seen.at], ['Recent Find Usages', [true, false], [300, 140]]);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.rb-recent-usages .rb-sql-statement-row')].every(row => row.offsetHeight === 24 && row.scrollWidth <= row.clientWidth)), true, 'the rows are shown whole');
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
    assert.equal((await state()).result, 1);

    // Surround With: rows with a sign whose key takes them at once, the live templates under a head of their own.
    const surround = () => page.evaluate(() => {
      // The numbered lists are styled inside the workbench, which is what the popup is put into.
      document.getElementById('root').className = 'monaco-workbench rb-workbench';
      window.result = 'pending'; window.calls.length = 0;
      window.controller.chooseUnwrap({ name: 'Surround With', choices: [{ label: 'if', sign: '1.', key: '1' }, { label: 'Runnable', sign: '0.', key: '0' }, { label: 'region...endregion Comments', sign: 'C.', key: 'C' },
        { label: 'Into a call', sign: 'C .', head: 'Live Templates', line: true }, { label: 'Under a lock', sign: 'RL.', key: 'R' }, { label: 'Configure Live Templates…', line: true }] }).then(index => (window.result = index ?? 'none'));
    });
    const listed = () => page.evaluate(() => {
      const popup = document.querySelector('.rb-numbered'), box = popup?.getBoundingClientRect(), head = popup?.querySelector('.rb-numbered-head');
      return { open: !!popup, old: !!document.querySelector('.rb-sql-statement-chooser'), title: head?.textContent, middle: head && getComputedStyle(head).textAlign, at: box && [Math.round(box.left), Math.round(box.top)], focus: document.activeElement?.className, result: window.result,
        // Each part of the list in its order: a line, a head, or a row with what is underlined in front of a bar.
        parts: [...popup?.querySelector('.rb-numbered-list').children ?? []].map(part => part.className === 'rb-numbered-line' ? '---' : part.className === 'rb-numbered-title' ? `<${part.textContent}>`
          : `${[...part.querySelectorAll('span')].filter(span => getComputedStyle(span).textDecorationLine === 'underline').map(span => span.textContent).join('')}|${part.textContent}${part.getAttribute('aria-selected') === 'true' ? ' *' : ''}`),
        heights: [...popup?.querySelectorAll('.rb-numbered-row') ?? []].map(row => row.offsetHeight), tips: [...popup?.querySelectorAll('[title]') ?? []].length };
    });
    await surround();
    let list = await listed();
    assert.deepEqual([list.open, list.old, list.title, list.middle, list.at, list.focus, list.tips], [true, false, 'Surround With', 'center', [300, 140], 'rb-numbered-list', 0]);
    assert.deepEqual(list.parts, ['1|1. if *', '0|0. Runnable', 'C|C. region...endregion Comments', '---', '<Live Templates>', '|C . Into a call', 'R|RL. Under a lock', '---', '|Configure Live Templates…'], 'the key of a row is underlined, and a sign without a key is not');
    assert.deepEqual(list.heights, [24, 24, 24, 24, 24, 24]);
    // A letter that is no key leaves the list open. The letter two rows share belongs to the one that has it as its key.
    await page.keyboard.press('x');
    assert.equal((await listed()).result, 'pending');
    await page.keyboard.press('c');
    assert.deepEqual([(list = await listed()).open, list.result], [false, 2]);
    await surround(); await page.keyboard.press('R');
    assert.equal((await listed()).result, 4);
    await surround(); await page.keyboard.press('0');
    assert.equal((await listed()).result, 1);
    // The arrows, Enter, Escape and the mouse work as in the other lists.
    await surround(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    assert.equal((await listed()).parts[5], '|C . Into a call *');
    await page.keyboard.press('Enter');
    assert.equal((await listed()).result, 3);
    await surround(); await page.keyboard.press('End');
    assert.equal((await listed()).parts.at(-1), '|Configure Live Templates… *');
    await page.keyboard.press('Escape');
    assert.deepEqual([(list = await listed()).open, list.result], [false, 'none']);
    await surround(); await page.click('.rb-numbered-row >> nth=4');
    assert.equal((await listed()).result, 4);
    assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), ['focusEditor'], 'the editor has the keys again');
  } finally {
    await browser.close();
  }
});
