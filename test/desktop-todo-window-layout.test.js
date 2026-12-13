'use strict';

// The inside of the TODO tool window against IntelliJ IDEA's recordings, measured from the top left of the tool window's body
// (x 49 and y 674 in orig-idea/todo-toolwindow-0281.png, todo-current-file-0282.png, todo-item-preview-0282.png and
// todo-scope-based-0282.png; the body is 1303 by 277 px there). DataGrip's window is the same inside (orig-dg/todo-toolwindow-0282.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { webviewHtml } = require('../src/db/todo-webview');
const { todoTreeRows } = require('../src/db/todo-tree');

const runtime = browserRuntime();
const near = (actual, expected) => Object.fromEntries(Object.entries(expected).map(([key, value]) =>
  [key, Math.abs(actual[key] - value) <= 1.5 ? 'ok' : `${actual[key]} for ${value}`]));
const ok = expected => Object.fromEntries(Object.keys(expected).map(key => [key, 'ok']));

test('TODO tool window places its tools, tree, Scope row and preview where IntelliJ IDEA does', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1303, height: 277 } });
  // The page's own script runs after a stand-in for the webview API, under the same nonce.
  const html = webviewHtml({ cspSource: "'self'" }), nonce = html.match(/'nonce-([^']+)'/)[1], open = `<script nonce="${nonce}">`;
  // Code OSS puts its default webview styles first in the head, with 20 px of side padding on the body (the installed 0.283.0 showed it).
  const defaults = '<style id="_defaultStyles">body { padding: 0 20px; }</style>';
  await page.setContent(html.replace('<head>', `<head>${defaults}`)
    .replace(open, `${open}window.sent=[];window.acquireVsCodeApi=()=>({postMessage:message=>window.sent.push(message)});</script>${open}`));
  await page.waitForFunction(() => window.sent.some(message => message.type === 'ready'));
  const files = [{ id: 'notes', name: 'Notes.java', root: { id: 'r', label: 'menu-observe' }, folders: [],
    items: [{ index: 0, line: 4, source: '    // TODO check the greeting text', column: 8, length: 25 },
      { index: 1, line: 8, source: '    // FIXME handle an empty name', column: 8, length: 23 }] }];
  const show = (tab, selected, extra = {}) => page.evaluate(message => window.postMessage(message, '*'),
    { type: 'results', tab, selected, rows: todoTreeRows(tab === 'current' ? files : [], { tab }).map(({ shown, ...row }) => row),
      canPrevious: false, canNext: false, scopes: [{ id: 'all', label: 'All Places' }], scopeId: 'all', filters: [], filter: '',
      singleClick: false, preview: true, modules: false, packages: true, flatten: false, ...extra });
  const measure = () => page.evaluate(() => {
    const out = {}, box = element => element.getBoundingClientRect();
    const textLeft = element => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().left; };
    for (const tool of document.querySelectorAll('.tool')) if (!tool.hidden) {
      out[`x ${tool.title}`] = box(tool).left; out[`y ${tool.title}`] = box(tool).top; out[`width ${tool.title}`] = box(tool).width;
    }
    const rows = [...document.querySelectorAll('.row')];
    rows.forEach((row, index) => {
      out[`row ${index} top`] = box(row).top; out[`row ${index} height`] = box(row).height;
      const label = row.querySelector('.label'); if (label) out[`row ${index} text`] = textLeft(label.querySelector('.line') || label.firstChild || label);
      const glyph = row.querySelector('.glyph'); if (glyph) out[`row ${index} icon`] = box(glyph).left;
      const twisty = row.querySelector('.twisty'); if (twisty) out[`row ${index} twisty`] = box(twisty).left + box(twisty).width / 2;
    });
    const selected = document.querySelector('.row[aria-selected="true"]');
    if (selected) { out['selected left'] = box(selected).left; out['selected right'] = box(selected).right; }
    const preview = document.getElementById('preview');
    out['preview left'] = box(preview).left;
    const empty = document.getElementById('empty');
    if (!empty.hidden) { out['empty middle'] = box(empty).top + box(empty).height / 2; out['empty center'] = (box(empty).left + box(empty).right) / 2; }
    const scope = document.getElementById('scope-row');
    if (!scope.hidden) {
      out['Scope:'] = textLeft(scope.querySelector('label')); out['Scope: middle'] = box(scope.querySelector('label')).top + box(scope.querySelector('label')).height / 2;
      out['combo left'] = box(scope.querySelector('select')).left; out['combo top'] = box(scope.querySelector('select')).top;
      out['combo height'] = box(scope.querySelector('select')).height; out['combo width'] = box(scope.querySelector('select')).width;
      out['dots left'] = box(scope.querySelector('button')).left; out['dots width'] = box(scope.querySelector('button')).width;
    }
    const code = document.querySelector('.code-line');
    if (code) { out['code top'] = box(code).top; out['gutter right'] = box(code.querySelector('.gutter')).left + 30; out['code left'] = box(code.children[1]).left; }
    return out;
  });
  // Project with no items: the first row counts nothing and is selected; Preview Source is on and its empty text sits a third down.
  await show('project', 'summary');
  const tools = { 'x Previous TODO': 7, 'y Previous TODO': 5, 'x Next TODO': 7, 'y Next TODO': 31, 'y Filter TODO Items': 57,
    'y Navigate with Single Click': 83, 'y Expand All': 109, 'y Collapse All': 135, 'y View Options': 161, 'y Preview Source': 187,
    'width Preview Source': 24 };
  const project = { ...tools, 'row 0 top': 4, 'row 0 height': 24, 'row 0 text': 74, 'selected left': 51, 'selected right': 658,
    'preview left': 670, 'empty middle': 96, 'empty center': 986 };
  assert.deepEqual(near(await measure(), project), ok(project));
  // Current File: no View Options, the file row with its arrow, icon and name, then the items at 17 px with their line numbers.
  await show('current', '');
  const current = { 'y Preview Source': 161, 'row 0 top': 4, 'row 0 height': 24, 'row 0 twisty': 59, 'row 0 icon': 72, 'row 0 text': 92,
    'row 1 top': 28, 'row 1 height': 17, 'row 1 text': 92, 'row 2 top': 45 };
  assert.deepEqual(near(await measure(), current), ok(current));
  // A selected item: the preview's line numbers end at 750 and the code starts at 762, with 22 px lines from the top.
  await show('current', 'item:0');
  await page.evaluate(() => window.postMessage({ type: 'preview', id: 'item:0', first: 1, line: 4, column: 8, length: 25,
    lines: ['package demo;', '', 'class Notes {', '    // TODO check the greeting text', '}'] }, '*'));
  const preview = { 'code top': 0, 'gutter right': 701, 'code left': 713 };
  assert.deepEqual(near(await measure(), preview), ok(preview));
  // Scope Based: the Scope: row above the tree, the combo 300 by 34 from 89 with the 34 px ... button right against it, and the tree's
  // first row at 42.
  await show('scope', 'summary');
  const scope = { 'Scope:': 47, 'Scope: middle': 18.5, 'combo left': 89, 'combo top': 2, 'combo height': 34, 'combo width': 300,
    'dots left': 389, 'dots width': 34, 'row 0 top': 42 };
  assert.deepEqual(near(await measure(), scope), ok(scope));
});
