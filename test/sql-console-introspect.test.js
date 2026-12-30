'use strict';

// The line above a console whose schema was not read, and the list of its schemas (docs/desktop-04980-data-sources.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const runtime = browserRuntime(), browserOnly = { skip: runtime.skip || false };

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');

/** A page with the bar of a console that stands in the schema `stock`. `held` holds back the read of a schema until open(). */
async function openConsole(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './rocketbrainSqlConsoleToolbar'; export * from './rocketbrainEditorBanner';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px"><div class="part editor" style="position:absolute;left:100px;top:40px;width:900px;height:400px"><div class="content">
      <div class="editor-group-container active"><div class="breadcrumbs-below-tabs" style="display:flex;height:28px"><div class="breadcrumbs-control">crumbs</div></div><div class="editor-container" style="height:372px"><textarea id="editor"></textarea></div></div></div></div>
      <button id="global-execute">Run SQL</button></div>`);
  await tab.addScriptTag({ content: script });
  await tab.evaluate(() => {
    const page = window.page = { painted: [], console: 'one', ran: [], errors: [], read: ['shop'], held: false, open: () => {}, context: { isWorkspaceTrusted: true, 'rocketbrain.sqlToolbarRunnable': true, 'rocketbrain.sqlToolbarAutocommit': true, 'rocketbrain.dbFiles.managedConsoleActive': true,
      'rocketbrain.sqlToolbarSchema': 'stock', 'rocketbrain.sqlToolbarIntrospectedSchema': 'shop' } };
    const commands = {
      'rocketbrain.consoleToolbar.schemaState': async () => page.state === undefined ? { id: 'c', connectionId: 1, database: page.context['rocketbrain.sqlToolbarSchema'], introspected: 'shop', available: ['audit', 'garden', 'shop', 'stock'], profileId: 'source-a', connectionEpoch: 1 } : page.state,
      'rocketbrain.schemaCatalog.introspectedSchemas': async () => page.read,
      'rocketbrain.schemaCatalog.introspectSchema': async ({ schema }) => { if (page.held) await new Promise(done => { page.open = done; }); if (page.failure) throw Error(page.failure); page.read.push(schema); page.context['rocketbrain.sqlToolbarIntrospectedSchema'] = schema; return page.read; }
    };
    // What the workbench does with its banners (updateEditorBanners in rocketbrainTitlebar.ts), for one editor.
    const container = document.querySelector('.editor-container'), text = document.getElementById('editor');
    const editor = { getContainerDomNode: () => container, getLayoutInfo: () => ({ width: 900, height: 372 }), layout: size => { text.style.height = size.height + 'px'; } };
    const host = { element(tag, name) { const part = document.createElement(tag); part.className = name; return part; } };
    let banner;
    const onUnread = () => {
      if (!bar || bar.isUnread({ toString: () => `rocketbrain-console:/${page.console}` }) === Boolean(banner)) return;
      if (banner) { banner.remove(); banner = undefined; made.setEditorInset(editor, 'top', 0); return; }
      banner = made.createEditorBanner(host, made.sqlSchemaBanner, () => { void bar.introspect(); });
      container.prepend(banner); made.setEditorInset(editor, 'top', made.editorBannerHeight);
    };
    let bar;
    bar = made.createSqlConsoleToolbar({ onUnread, root: document.querySelector('.monaco-workbench'), window, styles: '', openParametersWindow: async () => { throw Error('not here'); }, editorPart: document.querySelector('.part.editor'), mode: () => 'database', context: key => page.context[key],
      activeResource: () => ({ scheme: 'rocketbrain-console', path: `/${page.console}`, toString: () => `rocketbrain-console:/${page.console}` }), globalExecute: () => document.getElementById('global-execute'), paint: row => { page.painted.push(row); }, onEditorChange: () => ({ dispose() {} }),
      execute: async (command, input) => { page.ran.push([command.split('.').pop(), input?.path ?? input]); return commands[command](input); }, error: error => page.errors.push(error.message) });
    page.refresh = () => bar.refresh(); page.settle = () => new Promise(done => setTimeout(done, 30));
    page.line = () => { const line = document.querySelector('.rb-editor-banner[data-state="schema"]'); return line && [line.children[1].textContent, line.lastChild.textContent, line.lastChild.disabled]; };
    page.places = () => ['.rb-editor-banner', '.rb-sql-console-toolbar', '#editor'].map(name => { const part = document.querySelector(name); if (!part) return null; const { y, height } = part.getBoundingClientRect(); return [y, height]; });
    page.press = () => document.querySelector('.rb-editor-banner[data-state="schema"] > button').click(); bar.refresh();
  });
  return tab;
}
const LINE = ['Current schema is not introspected.', 'Introspect schema'];

test('Introspect schema reads the schema of its console, and the line goes', browserOnly, async t => {
  const tab = await openConsole(t), seen = await tab.evaluate(async () => {
    const { page } = window, seen = [page.line()]; page.held = true; page.press(); page.press(); await page.settle(); seen.push(page.line());
    // Another console in a schema nobody read has a button of its own.
    page.console = 'two'; page.refresh(); seen.push(page.line()); page.console = 'one'; page.refresh(); page.open(); await page.settle(); return [...seen, page.line(), page.ran, page.errors];
  });
  assert.deepEqual(seen, [[...LINE, false], [...LINE, true], [...LINE, false], null, [['schemaState', '/one'], ['introspectSchema', { profileId: 'source-a', schema: 'stock' }]], []]);
});

test('the line stands above the bar of the console, and the text gets its place back once the schema is read', browserOnly, async t => {
  const tab = await openConsole(t), seen = await tab.evaluate(async () => {
    const { page } = window, seen = [page.places()], bar = document.querySelector('.rb-sql-console-toolbar'); page.press(); await page.settle();
    seen.push(page.places(), bar === document.querySelector('.rb-sql-console-toolbar') && bar.parentElement.className);
    // Back in a schema nobody read, then in an editor without a console.
    page.context['rocketbrain.sqlToolbarSchema'] = 'garden'; page.refresh(); seen.push(page.places());
    page.context['rocketbrain.dbFiles.managedConsoleActive'] = false; page.refresh(); return [...seen, page.places(), document.querySelector('.rb-sql-console-host')];
  });
  const unread = [[40, 28], [68, 32], [100, 340]];
  assert.deepEqual(seen, [unread, [null, [40, 28], [68, 372]], 'breadcrumbs-below-tabs rb-sql-console-host', unread, [null, null, [68, 372]], null]);
});

test('the color of the data source goes with the bar, and leaves the place it was in', browserOnly, async t => {
  const tab = await openConsole(t), seen = await tab.evaluate(async () => {
    const { page } = window, places = page.painted.map(row => row && row.className); page.painted.length = 0; page.press(); await page.settle();
    return [places.at(-1), page.painted.at(-1).className, page.painted.at(-1) === document.querySelector('.rb-sql-console-toolbar').parentElement];
  });
  assert.deepEqual(seen, ['editor-container rb-editor-inset-top', 'breadcrumbs-below-tabs rb-sql-console-host', true]);
});

test('a read that failed, or a console that is not connected, leaves the line and its button', browserOnly, async t => {
  const tab = await openConsole(t), seen = await tab.evaluate(async () => {
    const { page } = window, seen = []; page.failure = 'The server does not answer.'; page.press(); await page.settle(); seen.push(page.line(), page.errors.splice(0));
    page.state = null; page.ran.length = 0; page.press(); await page.settle(); return [...seen, page.line(), page.ran, page.errors];
  });
  assert.deepEqual(seen, [[...LINE, false], ['The server does not answer.'], [...LINE, false], [['schemaState', '/one']], []]);
});

test('the list of schemas has all that were read above the others', browserOnly, async t => {
  const tab = await openConsole(t), rows = await tab.evaluate(async () => {
    const { page } = window; page.read = ['shop', 'garden']; document.querySelector('[aria-label="stock"]').click(); await page.settle();
    return [...document.querySelector('.rb-sql-console-schema-menu').children].map(row => [row.textContent, row.getAttribute('aria-checked')]);
  });
  assert.deepEqual(rows, [['shop', 'false'], ['garden', 'false'], ['Non-Introspected', null], ['audit', 'false'], ['stock', 'true']]);
});
